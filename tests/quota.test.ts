import test from 'node:test';
import assert from 'node:assert/strict';
import { readQuotaSnapshot, QuotaNoticeTracker, withQuotaHeaders } from '../lib/quota.ts';

const resetAt = '2026-11-06T16:00:00Z';
const headers = (remaining: string, limit = '3', credits = '0', reset = resetAt) =>
  new Headers({
    'X-Wenxing-Quota-Remaining': remaining,
    'X-Wenxing-Quota-Limit': limit,
    'X-Wenxing-Quota-Credits': credits,
    'X-Wenxing-Quota-Reset': reset,
  });

test('quota parser accepts 3/day free quota, paid credits and legacy 7/day while rejecting invalid values', () => {
  assert.deepEqual(readQuotaSnapshot(headers('2', '3', '30')), { remaining: 2, limit: 3, credits: 30, resetAt });
  assert.deepEqual(readQuotaSnapshot(headers('3', '7', '0')), { remaining: 3, limit: 7, credits: 0, resetAt });
  for (const h of [
    new Headers(),
    headers('-1'),
    headers('4', '3'),
    headers('3.5'),
    headers(''),
    headers('2', '3', '-1'),
    headers('2', '3', '0', 'invalid'),
  ]) {
    assert.equal(readQuotaSnapshot(h), null);
  }
});

test('low allowance warns once per day and exhaustion only fires when both free and paid credits are zero', () => {
  const tracker = new QuotaNoticeTracker();
  assert.equal(tracker.next({ remaining: 2, limit: 3, credits: 0, resetAt }), null);
  assert.equal(tracker.next({ remaining: 0, limit: 3, credits: 5, resetAt }), null);
  assert.equal(tracker.next({ remaining: 1, limit: 3, credits: 0, resetAt }), 'low');
  assert.equal(tracker.next({ remaining: 1, limit: 3, credits: 0, resetAt }), null);
  assert.equal(tracker.next({ remaining: 0, limit: 3, credits: 0, resetAt }), 'exhausted');
  assert.equal(tracker.next({ remaining: 0, limit: 3, credits: 0, resetAt }), null);
  assert.equal(tracker.next({ remaining: 1, limit: 3, credits: 0, resetAt: '2026-11-07T16:00:00Z' }), 'low');
});

test('opening another device with one remaining request still receives the low allowance warning', () => {
  assert.equal(new QuotaNoticeTracker().next({ remaining: 1, limit: 3, credits: 0, resetAt }), 'low');
});

test('quota metadata preserves failed model response content and prevents shared caching', async () => {
  const response = withQuotaHeaders(
    Response.json({ message: 'model unavailable' }, { status: 502, headers: { 'Retry-After': '10' } }),
    headers('2', '3', '10'),
  );
  assert.equal(response.status, 502);
  assert.equal(response.headers.get('Retry-After'), '10');
  assert.equal(response.headers.get('X-Wenxing-Quota-Remaining'), '2');
  assert.equal(response.headers.get('X-Wenxing-Quota-Credits'), '10');
  assert.match(response.headers.get('Cache-Control')!, /private.*no-store/);
  assert.deepEqual(await response.json(), { message: 'model unavailable' });
});
