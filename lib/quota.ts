export const FREE_DAILY_LIMIT = 3;
export type QuotaSnapshot = { remaining: number; limit: number; credits: number; resetAt: string };
export type QuotaNoticeKind = 'low' | 'exhausted';

export function readQuotaSnapshot(headers: Headers): QuotaSnapshot | null {
  const remaining = headers.get('X-Wenxing-Quota-Remaining');
  const limitRaw = headers.get('X-Wenxing-Quota-Limit');
  const creditsRaw = headers.get('X-Wenxing-Quota-Credits');
  const resetAt = headers.get('X-Wenxing-Quota-Reset');
  if (
    remaining === null ||
    !/^\d+$/.test(remaining) ||
    !limitRaw ||
    !/^\d+$/.test(limitRaw) ||
    !resetAt ||
    !Number.isFinite(Date.parse(resetAt))
  ) {
    return null;
  }
  const limit = Number(limitRaw);
  const count = Number(remaining);
  if (!Number.isSafeInteger(limit) || (limit !== 3 && limit !== 7)) return null;
  if (!Number.isSafeInteger(count) || count < 0 || count > limit) return null;
  let credits = 0;
  if (creditsRaw !== null) {
    if (!/^\d+$/.test(creditsRaw)) return null;
    credits = Number(creditsRaw);
    if (!Number.isSafeInteger(credits) || credits < 0) return null;
  }
  return { remaining: count, limit, credits, resetAt };
}

export class QuotaNoticeTracker {
  private resetAt = '';
  private low = false;
  private exhausted = false;

  next(quota: QuotaSnapshot): QuotaNoticeKind | null {
    if (quota.resetAt !== this.resetAt) {
      this.resetAt = quota.resetAt;
      this.low = false;
      this.exhausted = false;
    }
    const totalAvailable = quota.remaining + quota.credits;
    if (totalAvailable === 0 && !this.exhausted) {
      this.exhausted = true;
      return 'exhausted';
    }
    const lowThreshold = quota.limit <= 3 ? 1 : 3;
    if (totalAvailable > 0 && totalAvailable <= lowThreshold && !this.low) {
      this.low = true;
      return 'low';
    }
    return null;
  }
}

export function withQuotaHeaders(response: Response, quotaHeaders: Headers): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of quotaHeaders) headers.set(name, value);
  headers.set('Cache-Control', 'private, no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
