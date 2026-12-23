-- WenXing: Free tier 3 requests/day + permanent paid credits + self-service redemption codes
-- Run this once in your Supabase SQL Editor to activate 3/day free quota & recharge codes.
begin;

create table if not exists public.wenxing_credits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  total_purchased integer not null default 0 check (total_purchased >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.wenxing_redeem_codes (
  code text primary key,
  credits integer not null check (credits > 0 and credits <= 10000),
  note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz
);

alter table public.wenxing_credits enable row level security;
alter table public.wenxing_redeem_codes enable row level security;
revoke all on table public.wenxing_credits from public, anon, authenticated;
revoke all on table public.wenxing_redeem_codes from public, anon, authenticated;

create or replace function public.wenxing_quota_status()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Shanghai')::date;
  used_today integer := 0;
  paid_balance integer := 0;
begin
  if not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null) then
    raise exception 'Verified account required' using errcode='42501';
  end if;
  select coalesce(used, 0) into used_today from public.wenxing_generation_budget where day=today and actor=auth.uid()::text;
  select coalesce(balance, 0) into paid_balance from public.wenxing_credits where user_id=auth.uid();
  return jsonb_build_object(
    'remaining', greatest(0, 3 - coalesce(used_today, 0)),
    'limit', 3,
    'credits', coalesce(paid_balance, 0),
    'reset_at', ((today + 1)::timestamp at time zone 'Asia/Shanghai')
  );
end;
$$;

create or replace function public.wenxing_consume_generation()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  moment timestamptz := clock_timestamp();
  today date := (moment at time zone 'Asia/Shanghai')::date;
  reset_at timestamptz := ((today + 1)::timestamp at time zone 'Asia/Shanghai');
  global_used integer;
  person public.wenxing_generation_budget%rowtype;
  paid_balance integer := 0;
  wait_seconds integer;
  metadata jsonb;
begin
  if not exists(select 1 from auth.users where id=owner_id and email_confirmed_at is not null) then
    raise exception 'Verified account required' using errcode='42501';
  end if;

  insert into public.wenxing_generation_budget(day, actor) values(today, 'global') on conflict do nothing;
  select used into global_used from public.wenxing_generation_budget where day=today and actor='global' for update;

  insert into public.wenxing_generation_budget(day, actor) values(today, owner_id::text) on conflict do nothing;
  select * into person from public.wenxing_generation_budget where day=today and actor=owner_id::text for update;

  insert into public.wenxing_credits(user_id, balance) values(owner_id, 0) on conflict do nothing;
  select balance into paid_balance from public.wenxing_credits where user_id=owner_id for update;

  wait_seconds := greatest(1, ceil(extract(epoch from (reset_at - moment)))::integer);
  metadata := jsonb_build_object(
    'remaining', greatest(0, 3 - person.used),
    'limit', 3,
    'credits', paid_balance,
    'reset_at', reset_at
  );

  if person.last_request > moment - interval '10 seconds' then
    return metadata || jsonb_build_object(
      'allowed', false,
      'reason', 'interval',
      'retry_after', greatest(1, ceil(extract(epoch from (person.last_request + interval '10 seconds' - moment)))::integer)
    );
  end if;

  if global_used >= 1000 then
    return metadata || jsonb_build_object('allowed', false, 'reason', 'site_daily', 'retry_after', wait_seconds);
  end if;

  -- Priority 1: Use daily free quota (3/day)
  if person.used < 3 then
    update public.wenxing_generation_budget
      set used = used + 1, last_request = moment
      where day = today and actor in ('global', owner_id::text);
    return jsonb_build_object(
      'allowed', true,
      'remaining', greatest(0, 2 - person.used),
      'limit', 3,
      'credits', paid_balance,
      'reset_at', reset_at
    );
  end if;

  -- Priority 2: Consume permanent paid credits when free quota is exhausted
  if paid_balance > 0 then
    update public.wenxing_credits
      set balance = balance - 1, updated_at = moment
      where user_id = owner_id;
    update public.wenxing_generation_budget
      set used = used + 1, last_request = moment
      where day = today and actor in ('global', owner_id::text);
    return jsonb_build_object(
      'allowed', true,
      'remaining', 0,
      'limit', 3,
      'credits', paid_balance - 1,
      'reset_at', reset_at
    );
  end if;

  return metadata || jsonb_build_object('allowed', false, 'reason', 'account_daily', 'retry_after', wait_seconds);
end;
$$;

create or replace function public.wenxing_redeem_code(p_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  clean_code text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g'));
  row_code public.wenxing_redeem_codes%rowtype;
  new_balance integer;
begin
  if not exists(select 1 from auth.users where id=owner_id and email_confirmed_at is not null) then
    raise exception '请先完成邮箱验证后再兑换卡密' using errcode='42501';
  end if;
  if length(clean_code) < 6 or length(clean_code) > 64 then
    raise exception '卡密格式不正确，请核对后重试' using errcode='22023';
  end if;

  select * into row_code from public.wenxing_redeem_codes where code = clean_code for update;
  if not found then
    raise exception '卡密不存在，请检查是否输入有误' using errcode='22023';
  end if;
  if row_code.redeemed_by is not null then
    raise exception '该卡密已被兑换使用' using errcode='22023';
  end if;

  update public.wenxing_redeem_codes
    set redeemed_by = owner_id, redeemed_at = now()
    where code = clean_code;

  insert into public.wenxing_credits(user_id, balance, total_purchased, updated_at)
    values(owner_id, row_code.credits, row_code.credits, now())
    on conflict (user_id) do update
    set balance = public.wenxing_credits.balance + excluded.balance,
        total_purchased = public.wenxing_credits.total_purchased + excluded.total_purchased,
        updated_at = now()
    returning balance into new_balance;

  return jsonb_build_object('added', row_code.credits, 'balance', new_balance);
end;
$$;

create or replace function public.wenxing_admin_create_codes(p_credits integer, p_count integer default 1, p_note text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid := auth.uid();
  i integer;
  raw_hex text;
  gen_code text;
  codes text[] := array[]::text[];
begin
  if not exists(select 1 from auth.users where id=owner_id and email_confirmed_at is not null and raw_app_meta_data->'wenxing_admin'='true'::jsonb) then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  if p_credits is null or p_credits < 1 or p_credits > 10000 then
    raise exception '单张卡密次数需在 1~10000 之间' using errcode='22023';
  end if;
  if p_count is null or p_count < 1 or p_count > 50 then
    raise exception '单次最多生成 50 张卡密' using errcode='22023';
  end if;

  for i in 1..p_count loop
    raw_hex := upper(md5(gen_random_uuid()::text || clock_timestamp()::text || i::text));
    gen_code := 'WX-' || substr(raw_hex, 1, 4) || '-' || substr(raw_hex, 5, 4) || '-' || substr(raw_hex, 9, 4);
    insert into public.wenxing_redeem_codes(code, credits, note, created_by)
      values(gen_code, p_credits, left(coalesce(p_note, ''), 120), owner_id);
    codes := array_append(codes, gen_code);
  end loop;

  return jsonb_build_object('codes', to_jsonb(codes), 'credits', p_credits);
end;
$$;

create or replace function public.wenxing_admin_dashboard(p_offset integer default 0, p_search text default '')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  today date := (now() at time zone 'Asia/Shanghai')::date;
  result jsonb;
begin
  if not exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null and raw_app_meta_data->'wenxing_admin'='true'::jsonb) then
    raise exception 'Administrator required' using errcode='42501';
  end if;
  if p_offset is null or p_offset < 0 or p_offset > 1000000 or p_search is null or length(p_search) > 200 then
    raise exception 'Invalid page or search' using errcode='22023';
  end if;
  with filtered as (
    select u.id, coalesce(u.email, '') as email, u.created_at, u.email_confirmed_at is not null as verified,
      coalesce(u.raw_app_meta_data->'wenxing_admin'='true'::jsonb, false) as admin, u.last_sign_in_at, a.last_seen,
      coalesce(b.used, 0) as used, greatest(0, 3 - coalesce(b.used, 0)) as remaining,
      coalesce(c.balance, 0) as credits, w.updated_at as cloud_saved_at
    from auth.users u
      left join public.wenxing_activity a on a.user_id = u.id
      left join public.wenxing_generation_budget b on b.day = today and b.actor = u.id::text
      left join public.wenxing_credits c on c.user_id = u.id
      left join public.wenxing_workspaces w on w.user_id = u.id
    where p_search = '' or strpos(lower(coalesce(u.email, '')), lower(p_search)) > 0 or strpos(u.id::text, lower(p_search)) > 0
  ), page_rows as (select * from filtered order by created_at desc, id limit 20 offset p_offset)
  select jsonb_build_object(
    'summary', (select jsonb_build_object(
      'registered', count(*),
      'verified', count(*) filter (where u.email_confirmed_at is not null),
      'today', count(*) filter (where a.last_seen >= today::timestamp at time zone 'Asia/Shanghai'),
      'online', count(*) filter (where a.last_seen >= now() - interval '2 minutes'),
      'requests', coalesce((select used from public.wenxing_generation_budget where day=today and actor='global'), 0)
    ) from auth.users u left join public.wenxing_activity a on a.user_id = u.id),
    'total', (select count(*) from filtered),
    'offset', p_offset,
    'users', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc, p.id) from page_rows p), '[]'::jsonb),
    'days', (select jsonb_agg(jsonb_build_object('day', d.day::date, 'requests', coalesce(b.used, 0)) order by d.day)
      from pg_catalog.generate_series((today - 29)::timestamp, today::timestamp, interval '1 day') d(day)
      left join public.wenxing_generation_budget b on b.day = d.day::date and b.actor = 'global')
  ) into result;
  return result;
end;
$$;

revoke all on function public.wenxing_quota_status(), public.wenxing_consume_generation(), public.wenxing_redeem_code(text), public.wenxing_admin_create_codes(integer, integer, text), public.wenxing_admin_dashboard(integer, text) from public, anon;
grant execute on function public.wenxing_quota_status(), public.wenxing_consume_generation(), public.wenxing_redeem_code(text), public.wenxing_admin_create_codes(integer, integer, text), public.wenxing_admin_dashboard(integer, text) to authenticated;

commit;
