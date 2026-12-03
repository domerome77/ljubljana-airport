// Static passenger-facing copy (benefits, steps, FAQ).
export const STEPS = [
  { title: 'Choose your van', text: 'Pick Ljubljana or Bled, shared or private, and the departure that suits you. You see exactly how many seats are left.' },
  { title: 'Pay securely online', text: 'Credit card (Visa, Mastercard), Apple Pay, Google Pay or Revolut Pay. No account needed — just your email for the ticket and the invoice.' },
  { title: 'Find your van by its plate', text: 'Your ticket shows the licence plate and a map to the GoOpti shuttle points. Tell the driver your address in Ljubljana or Bled.' },
];

export type FaqTopic = 'General' | 'Pricing' | 'Booking';
export const FAQ: Record<FaqTopic, { q: string; a: string }[]> = {
  General: [
    { q: 'Where do you drop me off?', a: 'Anywhere in Ljubljana or Bled — just tell the driver your address when you board. No need to enter it online.' },
    { q: 'What is the difference between shared and private?', a: 'Shared: you pay per seat and share the van with other travellers. Private: the whole van is yours, for one price, even if you travel alone.' },
    { q: 'Where do I meet the van?', a: 'At the GoOpti shuttle points 1–2: from the arrivals exit turn right, walk past the GoOpti info desk and cross the road. Your ticket includes the map and the licence plate of your van.' },
    { q: 'What if my flight is late?', a: 'Come to the GoOpti info desk in arrivals. We will do our best to put you on the next van with free seats.' },
  ],
  Pricing: [
    { q: 'How much does a ride cost?', a: 'Shared rides are priced per seat and private vans per van. The exact price for your departure is shown before you pay — what you see is what you pay.' },
    { q: 'Is there a discount for groups?', a: 'Yes. Book several seats together on a shared ride and a group discount is applied automatically — you see it in the price before you pay.' },
    { q: 'Why can prices differ between departures?', a: 'The first seats on each van are the cheapest; prices can rise as the van fills up. Book early to get the best price.' },
    { q: 'How can I pay?', a: 'By credit card (Visa, Mastercard), Apple Pay, Google Pay or Revolut Pay. At the GoOpti desk you can also pay by card or in cash.' },
  ],
  Booking: [
    { q: 'Do I need an account?', a: 'No. Just enter your name and email — your ticket and invoice are sent there.' },
    { q: 'Do I get an invoice?', a: 'Yes. After payment you receive your ticket and, in a separate email, the invoice issued by Markun Borut d.o.o. You can add company details for a business invoice.' },
    { q: 'Can I book at the airport?', a: 'Yes — at the GoOpti info desk in arrivals. The desk sells the same seats as this website and prints your ticket.' },
    { q: 'How late can I book?', a: 'Until a few minutes before departure, as long as seats are left. Full vans disappear from the list automatically.' },
  ],
};

export const ROUTE_CARDS = [
  { code: 'LJU-LJ' as const, kicker: 'City', name: 'Ljubljana', desc: 'Any address in Ljubljana — hotel, apartment, bus or train station. Tell the driver when you board.' },
  { code: 'LJU-BLED' as const, kicker: 'Lake', name: 'Bled', desc: 'Any address in Bled — hotels, villas and guesthouses around the lake. Tell the driver when you board.' },
];
