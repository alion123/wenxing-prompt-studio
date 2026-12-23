'use client';
import { useEffect, useRef, useState } from 'react';
import { useAccount } from './AccountSession';
import { parseAdminDashboard, type AdminData } from '@/lib/admin-data';

const time = (s: string | null) =>
  s
    ? new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai',
        dateStyle: 'short',
        timeStyle: 'short',
        hour12: false,
      }).format(new Date(s))
    : '—';

export function AdminDashboard() {
  const { client } = useAccount();
  const [data, setData] = useState<AdminData | null>(null);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Admin redeem code generator state
  const [genCredits, setGenCredits] = useState(100);
  const [genCount, setGenCount] = useState(1);
  const [genNote, setGenNote] = useState('');
  const [genBusy, setGenBusy] = useState(false);
  const [genError, setGenError] = useState('');
  const [generatedCodes, setGeneratedCodes] = useState<string[]>([]);
  const [copiedCodes, setCopiedCodes] = useState(false);

  const serial = useRef(0);

  useEffect(() => {
    if (!client) return;
    const token = ++serial.current;
    let active = true;
    setLoading(true);
    setError('');
    void (async () => {
      try {
        const { data, error } = await client.rpc('wenxing_admin_dashboard', {
          p_offset: offset,
          p_search: search,
        });
        if (error) throw error;
        const result = parseAdminDashboard(data);
        if (active && token === serial.current) setData(result);
      } catch {
        if (active) setError('无法读取管理后台。请检查登录权限或网络后重试。');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [client, offset, search, revision]);

  async function handleGenerateCodes(e: React.FormEvent) {
    e.preventDefault();
    if (!client || genBusy) return;
    setGenBusy(true);
    setGenError('');
    setCopiedCodes(false);
    try {
      const { data: res, error: rpcErr } = await client.rpc('wenxing_admin_create_codes', {
        p_credits: genCredits,
        p_count: genCount,
        p_note: genNote.trim(),
      });
      if (rpcErr) throw new Error(rpcErr.message || '生成失败');
      const list = (res as { codes?: string[] } | null)?.codes ?? [];
      setGeneratedCodes(list);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : '卡密生成失败，请先在 Supabase 执行最新迁移 SQL。');
    } finally {
      setGenBusy(false);
    }
  }

  async function copyAllCodes() {
    if (!generatedCodes.length) return;
    try {
      await navigator.clipboard.writeText(generatedCodes.join('\n'));
      setCopiedCodes(true);
      setTimeout(() => setCopiedCodes(false), 1800);
    } catch {
      // ignore
    }
  }

  return (
    <section className="admin-dashboard" aria-label="管理员后台">
      <h3>管理员后台</h3>
      <p>仅管理员可见。时间均为北京时间；账号明细不包含密码或用户提示词。</p>

      <form
        className="admin-search"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(query.trim());
          setOffset(0);
          setRevision((n) => n + 1);
        }}
      >
        <label htmlFor="admin-search">查找注册账号</label>
        <input
          id="admin-search"
          maxLength={200}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="邮箱或账号 ID"
        />
        <button type="submit" className="secondary" disabled={loading}>
          搜索
        </button>
        <button type="button" className="secondary" disabled={loading} onClick={() => setRevision((n) => n + 1)}>
          刷新后台
        </button>
      </form>

      {loading && <p role="status">正在读取后台…</p>}
      {error && <p role="alert">{error}</p>}

      {data && !loading && !error && (
        <>
          <div className="admin-metrics">
            {[
              ['注册账号', data.summary.registered],
              ['已验证', data.summary.verified],
              ['今日活跃', data.summary.today],
              ['当前在线约', data.summary.online],
              ['今日 AI 请求', data.summary.requests],
            ].map(([label, n]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{n}</strong>
              </div>
            ))}
          </div>
          <p>
            在线按最近2分钟心跳估算。AI 请求数是已预留次数，包含失败或停止后上游已受理的请求，并非成功生成数。免费用户每日 3 次；支持充值卡密叠加永久次数。
          </p>

          <details open style={{ margin: '14px 0', padding: '12px', border: '1px solid #e5dff7', borderRadius: '12px', background: '#faf8ff' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700, color: '#4c35b8' }}>生成充值卡密（发给扫码付款的用户）</summary>
            <form onSubmit={handleGenerateCodes} style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px', alignItems: 'center' }}>
              <select
                aria-label="卡密面额"
                value={genCredits}
                onChange={(e) => setGenCredits(Number(e.target.value))}
                style={{ padding: '6px 10px', borderRadius: '8px', border: '1px solid #d9d0f2' }}
              >
                <option value={30}>入门包 30 次（¥4.9）</option>
                <option value={100}>创作者包 100 次（¥12.9）</option>
                <option value={300}>畅享包 300 次（¥29.9）</option>
              </select>
              <input
                type="number"
                min={1}
                max={50}
                value={genCount}
                onChange={(e) => setGenCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                aria-label="生成数量"
                style={{ width: '74px', padding: '6px 8px', borderRadius: '8px', border: '1px solid #d9d0f2' }}
              />
              <input
                maxLength={100}
                value={genNote}
                onChange={(e) => setGenNote(e.target.value)}
                placeholder="备注（如买家微信名）"
                style={{ flex: '1 1 160px', padding: '6px 10px', borderRadius: '8px', border: '1px solid #d9d0f2' }}
              />
              <button type="submit" className="primary" disabled={genBusy}>
                {genBusy ? '生成中…' : '一键生成卡密'}
              </button>
            </form>
            {genError && <p role="alert" style={{ color: '#b91c1c', marginTop: '8px' }}>{genError}</p>}
            {generatedCodes.length > 0 && (
              <div style={{ marginTop: '10px' }}>
                <pre style={{ margin: '0 0 8px', padding: '10px', background: '#ffffff', borderRadius: '8px', border: '1px solid #e4dcf8', fontSize: '12px', overflowX: 'auto' }}>
                  {generatedCodes.join('\n')}
                </pre>
                <button type="button" className="secondary" onClick={copyAllCodes}>
                  {copiedCodes ? '已复制全部卡密' : '复制卡密'}
                </button>
              </div>
            )}
          </details>

          <div className="admin-table-scroll" tabIndex={0} aria-label="账号明细，可横向滚动">
            <table>
              <caption>注册账号明细（匹配 {data.total} 个）</caption>
              <thead>
                <tr>
                  {['邮箱 / 账号ID', '身份 / 验证', '注册时间', '最近登录', '最近活跃', '今日用量 / 充值余额', '最近云端保存'].map(
                    (x) => (
                      <th key={x} scope="col">
                        {x}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      {u.email}
                      <small>{u.id}</small>
                    </td>
                    <td>
                      {u.admin ? '管理员' : '普通用户'}
                      <small>{u.verified ? '已验证' : '待验证'}</small>
                    </td>
                    <td>{time(u.created_at)}</td>
                    <td>{time(u.last_sign_in_at)}</td>
                    <td>{time(u.last_seen)}</td>
                    <td>
                      已用 {u.used} · 免费剩 {u.remaining}
                      {typeof u.credits === 'number' ? ` · 充值 ${u.credits}` : ''}
                    </td>
                    <td>{time(u.cloud_saved_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.users.length && <p>未找到匹配账号。</p>}
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="secondary"
              disabled={offset === 0}
              onClick={() => setOffset((n) => Math.max(0, n - 20))}
            >
              上一页
            </button>
            <span>
              第 {Math.floor(offset / 20) + 1} 页，共 {Math.max(1, Math.ceil(data.total / 20))} 页
            </span>
            <button
              type="button"
              className="secondary"
              disabled={offset + 20 >= data.total}
              onClick={() => setOffset((n) => n + 20)}
            >
              下一页
            </button>
          </div>
          <details>
            <summary>最近30天 AI 请求明细</summary>
            <div className="admin-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>预留请求数</th>
                  </tr>
                </thead>
                <tbody>
                  {data.days.map((d) => (
                    <tr key={d.day}>
                      <td>{d.day}</td>
                      <td>{d.requests}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
