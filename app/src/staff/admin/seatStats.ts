import type { DepartureAdminView } from '../../api/Api';

/** One-line seat summary used on the board, the departures list and the manifest. */
export function seatStats(d: DepartureAdminView): string {
  return `sold ${d.soldSeats} · held ${d.heldSeats} · blocked ${d.blockedSeats} · free ${d.seatsLeft}`;
}
