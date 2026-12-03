// Return page after payment: polls the booking until Revolut confirms, then shows the ticket.
import { useCallback, useEffect, useState } from 'react';
import { ApiError, type PublicApi, type PublicBookingView } from '../api/Api';
import { formatEur } from '../domain/money';
import { Confirmation } from './Confirmation';

type DemoApi = PublicApi & { confirmPayment?: (id: string) => void; failPayment?: (id: string) => void };

export interface BookingResultProps {
  api: DemoApi; id: string; token: string; demo: boolean;
  /** First poll interval; grows by 1.5× per poll up to 30 s. */
  pollMs?: number;
  /** Stop polling after this long (the ticket email still arrives; the passenger can reload). */
  maxWaitMs?: number;
}

const MAX_POLL_MS = 30_000;

/**
 * Still waiting for Revolut: hold not finished, or the booking expired/was cancelled after a payment page was opened
 * (a late webhook may still confirm it — then it becomes paid or paid_overbooked).
 */
const awaitingPayment = (b: PublicBookingView) =>
  b.status === 'held' || ((b.status === 'expired' || b.status === 'cancelled') && b.paymentStarted === true);

export function BookingResult({ api, id, token, demo, pollMs = 3000, maxWaitMs = 30 * 60_000 }: BookingResultProps) {
  const [b, setB] = useState<PublicBookingView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [started] = useState(() => Date.now());
  const [timedOut, setTimedOut] = useState(false);

  const load = useCallback(async () => {
    try {
      setB(await api.getBooking(id, token));
      setErr(null);
    } catch (e) {
      setErr(e instanceof ApiError && e.code === 'NOT_FOUND' ? 'Booking not found. Please check the link in your email.' : 'Could not load your booking. Retrying…');
    } finally {
      setAttempt((n) => n + 1);
    }
  }, [api, id, token]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (demo || attempt === 0) return;
    const notFound = err !== null && err.startsWith('Booking not found');
    const keepPolling = (b === null && !notFound) || (b !== null && awaitingPayment(b));
    if (!keepPolling) return;
    if (Date.now() - started > maxWaitMs) { setTimedOut(true); return; }
    const t = setTimeout(() => void load(), Math.min(MAX_POLL_MS, pollMs * 1.5 ** Math.max(0, attempt - 1)));
    return () => clearTimeout(t);
  }, [attempt, b, err, demo, load, pollMs, maxWaitMs, started]);

  let body;
  if (!b) {
    body = <p className={err ? 'notice notice-bad' : ''}>{err ?? 'Loading your booking…'}</p>;
  } else if (b.status === 'paid_overbooked') {
    body = (
      <div className="result-wait" role="status">
        <h1>We received your payment of {formatEur(b.amount)}</h1>
        <p>It arrived after the seats on this departure were no longer available. <strong>Please don't go to the van yet</strong> —
          our team will contact you shortly to move you to the next departure or refund you in full.</p>
        <p>Booking {b.ref} · questions: <a href={`tel:${b.supportPhone.replace(/\s/g, '')}`}>{b.supportPhone}</a></p>
      </div>
    );
  } else if (b.status === 'paid') {
    body = (
      <>
        <div className="result-ok no-print">
          <h1>You're booked!</h1>
          <p>We've emailed your ticket and, separately, your invoice. Show this ticket to the driver.</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => window.print()}>Print ticket</button>
        </div>
        <Confirmation booking={b} />
      </>
    );
  } else if (timedOut && awaitingPayment(b)) {
    body = (
      <div className="result-wait" role="status">
        <h1>We're still waiting for the confirmation</h1>
        <p>If you completed the payment, your ticket will arrive by email as soon as the bank confirms it — or reload this page later.
          Booking {b.ref} · questions: {b.supportPhone}.</p>
      </div>
    );
  } else if (b.status !== 'held' && awaitingPayment(b)) {
    body = (
      <div className="result-wait" role="status">
        <span className="spinner" aria-hidden="true" />
        <h1>Verifying your payment…</h1>
        <p>Your reservation time ran out while you were paying. If the payment went through, we'll confirm it here and by email within a few minutes.
          If it didn't, no money was taken. Questions: {b.supportPhone}.</p>
      </div>
    );
  } else if (b.status === 'held') {
    body = demo && api.confirmPayment ? (
      <div className="demo-pay">
        <div className="demo-pay-kicker">Revolut checkout · demo simulation</div>
        <h1>{formatEur(b.amount)}</h1>
        <p>{b.routeName} · booking {b.ref}</p>
        <div className="demo-pay-actions">
          <button type="button" className="btn btn-primary" onClick={() => { api.confirmPayment!(id); void load(); }}>Pay {formatEur(b.amount)} (test)</button>
          <button type="button" className="btn btn-ghost" onClick={() => { api.failPayment?.(id); void load(); }}>Cancel payment</button>
        </div>
        <p className="muted">In the live app this step is Revolut's secure payment page.</p>
      </div>
    ) : (
      <div className="result-wait" role="status">
        <span className="spinner" aria-hidden="true" />
        <h1>Confirming your payment…</h1>
        <p>This usually takes a few seconds. Your ticket will also arrive by email.</p>
      </div>
    );
  } else {
    body = (
      <div className="result-fail">
        <h1>Payment not completed — your seats were released</h1>
        <p>No money was taken for this booking. You can choose a departure again.</p>
        <a className="btn btn-primary" href="#/">Back to departures</a>
      </div>
    );
  }
  return <main className="result-page"><div className="result-inner">{body}</div></main>;
}
