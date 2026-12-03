// Admin banner: open payment problems raised by the Revolut webhook (amount mismatch, double payment, paid without a seat).
// Each needs a person: refund/rebook in Revolut Business or the Bookings page, then mark it resolved. See docs/RUNBOOK.md.
import { useState } from 'react';
import type { Api, PaymentAlert } from '../../api/Api';
import { formatLocal } from '../../domain/time';
import { errMsg, useLoad } from '../useLoad';

const TITLES: Record<PaymentAlert['kind'], string> = {
  amount_mismatch: 'Payment amount does not match the booking — booking NOT marked paid',
  duplicate_payment: 'Booking paid twice — refund the second payment in Revolut Business',
  overbooked: 'Paid but no seat — rebook (Bookings → Move) or refund the passenger',
};

export function PaymentAlerts({ api }: { api: Api }) {
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const { data } = useLoad(() => api.listPaymentAlerts(), [api, version]);
  if (!data || data.length === 0) return null;
  const resolve = async (id: string) => {
    try { await api.resolvePaymentAlert(id); setVersion((v) => v + 1); } catch (e) { setMsg(errMsg(e)); }
  };
  return (
    <section className="panel alerts" aria-label="Payment alerts">
      <h2 style={{ margin: 0 }}>Payment alerts ({data.length})</h2>
      {msg && <p className="notice notice-bad" role="alert">{msg}</p>}
      <ul className="alert-list">
        {data.map((a) => (
          <li key={a.id} className="notice notice-bad">
            <strong>{TITLES[a.kind]}</strong>
            <span> · booking {a.bookingRef ?? '—'} · {formatLocal(a.createdAt, 'datetime')}</span>
            {Object.keys(a.details).length > 0 && <small className="alert-details">{Object.entries(a.details).map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}</small>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void resolve(a.id)}>Mark resolved</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
