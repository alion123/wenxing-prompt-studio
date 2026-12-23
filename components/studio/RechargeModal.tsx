'use client';
import { useEffect, useState } from 'react';
import { Check, Copy, Sparkles, X, Ticket } from 'lucide-react';
import { useAccount } from './AccountSession';
import type { QuotaSnapshot } from '@/lib/quota';
import './RechargeModal.css';

const TIERS = [
  {
    id: 'starter',
    name: '入门加油包',
    price: '4.9',
    credits: 30,
    unit: '约 ¥0.16 / 次',
    desc: '适合轻度日常创作，永久有效不过期',
  },
  {
    id: 'creator',
    name: '创作者推荐包',
    price: '12.9',
    credits: 100,
    unit: '约 ¥0.13 / 次',
    badge: '最划算',
    desc: '深度打磨代码、绘画与分镜提示词首选',
  },
  {
    id: 'pro',
    name: '高频畅享包',
    price: '29.9',
    credits: 300,
    unit: '约 ¥0.10 / 次',
    desc: '高频团队/自媒体批量创作，单价更低',
  },
] as const;

export function RechargeModal({
  quota,
  onClose,
}: {
  quota: QuotaSnapshot | null;
  onClose: () => void;
}) {
  const { client, session } = useAccount();
  const [selectedId, setSelectedId] = useState<(typeof TIERS)[number]['id']>('creator');
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);

  const selected = TIERS.find((t) => t.id === selectedId) ?? TIERS[1];
  const email = session?.user.email ?? '';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function copyEmail() {
    if (!email) return;
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  async function redeem(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = code.trim();
    if (!cleaned || !client || submitting) return;
    setSubmitting(true);
    setStatus(null);
    try {
      const { data, error } = await client.rpc('wenxing_redeem_code', { p_code: cleaned });
      if (error) {
        throw new Error(error.message || '兑换失败，请核对卡密或确认已完成数据库升级。');
      }
      const res = data as { added?: number; balance?: number } | null;
      const added = res?.added ?? 0;
      const balance = res?.balance ?? 0;
      setCode('');
      setStatus({
        kind: 'ok',
        text: `兑换成功！已到账 ${added} 次永久额度，当前充值余额 ${balance} 次。`,
      });
      window.dispatchEvent(new Event('wenxing-quota-refresh'));
    } catch (err) {
      setStatus({
        kind: 'err',
        text: err instanceof Error ? err.message : '卡密兑换失败，请稍后重试。',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="wx-recharge-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="wx-recharge-modal" role="dialog" aria-modal="true" aria-labelledby="wx-recharge-title">
        <div className="wx-recharge-header">
          <div>
            <h2 id="wx-recharge-title" className="wx-recharge-title">
              <Sparkles size={20} color="#6b4ef6" />
              问形 · 次数充值中心
            </h2>
            <p className="wx-recharge-sub">
              免费用户每天享有 3 次免费 AI 额度（北京时间 00:00 重置）。充值次数永久有效，会在免费额度用完后自动接续抵扣。
            </p>
          </div>
          <button className="wx-recharge-close" type="button" onClick={onClose} aria-label="关闭充值窗口">
            <X size={18} />
          </button>
        </div>

        <div className="wx-balance-bar">
          <div className="wx-balance-box">
            <span>今日免费剩余</span>
            <strong>
              {quota ? quota.remaining : '—'}
              <small>/ {quota ? quota.limit : 3} 次</small>
            </strong>
          </div>
          <div className="wx-balance-box">
            <span>永久充值余额</span>
            <strong>
              {quota ? quota.credits : 0}
              <small>次（永不过期）</small>
            </strong>
          </div>
        </div>

        <div className="wx-tier-grid" role="radiogroup" aria-label="选择充值套餐">
          {TIERS.map((tier) => (
            <button
              key={tier.id}
              type="button"
              className={`wx-tier-card ${selectedId === tier.id ? 'selected' : ''}`}
              onClick={() => setSelectedId(tier.id)}
              aria-pressed={selectedId === tier.id}
            >
              {'badge' in tier && tier.badge && <span className="wx-tier-badge">{tier.badge}</span>}
              <span className="wx-tier-name">{tier.name}</span>
              <span className="wx-tier-price">
                ¥{tier.price} <small>/ {tier.credits} 次</small>
              </span>
              <span className="wx-tier-meta">{tier.unit}</span>
              <span className="wx-tier-meta">{tier.desc}</span>
            </button>
          ))}
        </div>

        <div className="wx-pay-grid">
          <div className="wx-qr-slot">
            {!qrFailed ? (
              <img
                src="/pay-qr.jpg"
                alt="微信支付收款码"
                onError={() => setQrFailed(true)}
              />
            ) : (
              <>
                <strong style={{ color: '#4c35b8', marginBottom: 4 }}>个人收款码位</strong>
                <span>站长将微信/支付宝收款码放入 public/pay-qr.png 后即可在此直接扫码付款</span>
              </>
            )}
          </div>

          <div className="wx-pay-steps">
            <div>
              已选套餐：<strong>{selected.name}（¥{selected.price} / {selected.credits} 次）</strong>
            </div>
            <ol>
              <li>使用微信扫描左侧收款码，支付对应金额 <strong>¥{selected.price}</strong>。</li>
              <li>
                付款备注你的注册邮箱（或联系站长核对后领取卡密）：
                {email && (
                  <div style={{ marginTop: 6 }}>
                    <button type="button" className="wx-email-copy" onClick={copyEmail}>
                      {copiedEmail ? <Check size={13} /> : <Copy size={13} />}
                      <span>{copiedEmail ? '已复制邮箱' : email}</span>
                    </button>
                  </div>
                )}
              </li>
              <li>在下方输入框填入 12 位卡密（如 <code>WX-XXXX-XXXX-XXXX</code>），点击立即兑换秒到账。</li>
            </ol>
          </div>
        </div>

        <div className="wx-redeem-box">
          <label htmlFor="wx-redeem-code" className="wx-redeem-label">
            <Ticket size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
            已有充值卡密？立即自助兑换
          </label>
          <form className="wx-redeem-form" onSubmit={redeem}>
            <input
              id="wx-redeem-code"
              className="wx-redeem-input"
              maxLength={64}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="输入卡密，例如 WX-A1B2-C3D4-E5F6"
              autoComplete="off"
            />
            <button type="submit" className="primary" disabled={!code.trim() || submitting}>
              {submitting ? '兑换中…' : '立即兑换'}
            </button>
          </form>
          {status && (
            <div className={`wx-redeem-msg ${status.kind}`} role="status">
              {status.text}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
