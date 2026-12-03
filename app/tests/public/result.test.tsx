import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { BookingResult } from '../../src/public/BookingResult';
import { fakeApi, paidView } from './fakeApi';

test('polls while held, then shows the ticket with plate', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const getBooking = vi.fn()
    .mockResolvedValueOnce({ ...paidView, status: 'held', plate: null })
    .mockResolvedValue(paidView);
  render(<BookingResult api={fakeApi({ getBooking })} id="bk1" token="tok" demo={false} pollMs={3000} />);
  expect(await screen.findByText('Confirming your payment…')).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
  expect(await screen.findByText('LJ-AB-123')).toBeInTheDocument();
  expect(screen.getByText('LJU-7K3F9Q')).toBeInTheDocument();
  expect(screen.getByText(/Tell your driver your address in Ljubljana/)).toBeInTheDocument();
  vi.useRealTimers();
});

test('expired booking explains that seats were released', async () => {
  render(<BookingResult api={fakeApi({ getBooking: vi.fn(async () => ({ ...paidView, status: 'expired', plate: null })) })} id="bk1" token="tok" demo={false} />);
  expect(await screen.findByText('Payment not completed — your seats were released')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Back to departures' })).toHaveAttribute('href', '#/');
});

test('demo mode shows a simulated Revolut panel that confirms payment', async () => {
  let status: 'held' | 'paid' = 'held';
  const api = { ...fakeApi({ getBooking: vi.fn(async () => (status === 'paid' ? paidView : { ...paidView, status: 'held' as const, plate: null })) }),
    confirmPayment: vi.fn(() => { status = 'paid'; }), failPayment: vi.fn() };
  render(<BookingResult api={api} id="bk1" token="tok" demo />);
  await userEvent.click(await screen.findByRole('button', { name: /Pay .* \(test\)/ }));
  expect(api.confirmPayment).toHaveBeenCalledWith('bk1');
  await waitFor(() => expect(screen.getByText('LJ-AB-123')).toBeInTheDocument());
});

test('a payment that arrived after the seats were gone is not shown as a ticket', async () => {
  render(<BookingResult api={fakeApi({ getBooking: vi.fn(async () => ({ ...paidView, status: 'paid_overbooked' as const })) })} id="bk1" token="tok" demo={false} />);
  expect(await screen.findByText(/We received your payment/)).toBeInTheDocument();
  expect(screen.getByText(/don't go to the van yet/i)).toBeInTheDocument();
  expect(screen.queryByText("You're booked!")).not.toBeInTheDocument();
  expect(screen.queryByText('LJ-AB-123')).not.toBeInTheDocument();
});

test('an expired hold with a started payment says "verifying", never "no money taken", and keeps polling', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const getBooking = vi.fn()
    .mockResolvedValueOnce({ ...paidView, status: 'expired', plate: null, paymentStarted: true })
    .mockResolvedValue(paidView);
  render(<BookingResult api={fakeApi({ getBooking })} id="bk1" token="tok" demo={false} pollMs={3000} />);
  expect(await screen.findByText(/Verifying your payment/)).toBeInTheDocument();
  expect(screen.queryByText(/No money was taken/)).not.toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(await screen.findByText('LJ-AB-123')).toBeInTheDocument();
  vi.useRealTimers();
});

test('polling keeps going (with back-off) past two minutes and survives a network error', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let calls = 0;
  const getBooking = vi.fn(async () => {
    calls++;
    if (calls === 2) throw new Error('offline');
    return calls < 8 ? { ...paidView, status: 'held' as const, plate: null } : paidView;
  });
  render(<BookingResult api={fakeApi({ getBooking })} id="bk1" token="tok" demo={false} pollMs={3000} />);
  for (let i = 0; i < 12; i++) await act(async () => { await vi.advanceTimersByTimeAsync(30_000); }); // 6 min, one re-render per step
  expect(await screen.findByText('LJ-AB-123')).toBeInTheDocument();
  vi.useRealTimers();
});

test('a booking cancelled while its payment was in progress is not shown as "no money taken"', async () => {
  render(<BookingResult api={fakeApi({ getBooking: vi.fn(async () => ({ ...paidView, status: 'cancelled' as const, plate: null, paymentStarted: true })) })} id="bk1" token="tok" demo={false} />);
  expect(await screen.findByText(/Verifying your payment/)).toBeInTheDocument();
  expect(screen.queryByText(/No money was taken/)).not.toBeInTheDocument();
});

test('when the wait runs out the page says to check email or reload instead of spinning forever', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(<BookingResult api={fakeApi({ getBooking: vi.fn(async () => ({ ...paidView, status: 'held' as const, plate: null })) })} id="bk1" token="tok" demo={false} pollMs={1000} maxWaitMs={5000} />);
  for (let i = 0; i < 6; i++) await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(await screen.findByText(/still waiting for the confirmation/i)).toBeInTheDocument();
  vi.useRealTimers();
});
