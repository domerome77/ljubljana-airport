// Pure filters over the public departure list, shared by the search hook and the list component.
import type { Product, PublicDeparture } from '../domain/types';

/** Can this departure take the request (enough free seats, or a free van for a private ride)? */
export function fits(d: PublicDeparture, product: Product, passengers: number): boolean {
  if (product === 'private') return d.privatePrice !== null && passengers <= d.capacity;
  return d.sharedFromPrice !== null && passengers <= d.seatsLeft;
}

/** Departures that sell the chosen product at all (independent of party size). */
export function visibleFor(departures: PublicDeparture[], product: Product): PublicDeparture[] {
  return departures.filter((d) => (product === 'private' ? d.privatePrice !== null : d.sharedFromPrice !== null));
}
