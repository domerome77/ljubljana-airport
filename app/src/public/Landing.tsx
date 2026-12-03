// Passenger landing page: hero with the booking card, information sections, FAQ.
import { useEffect, useState } from 'react';
import type { PublicApi } from '../api/Api';
import { formatEurShort } from '../domain/money';
import type { Product, RouteCode } from '../domain/types';
import '../styles/landing.css';
import { CheckoutForm } from './CheckoutForm';
import { FAQ, ROUTE_CARDS, STEPS, type FaqTopic } from './content';
import { CardIcon, DoorIcon, DriverIcon, MailIcon, PlateIcon, Plus, SeatsIcon, Tick, VanIcon } from './icons';
import { SearchCard } from './SearchCard';
import { useBookingSearch } from './useBookingSearch';

const asset = (p: string) => `${import.meta.env.BASE_URL}assets/${p}`;
const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });

function useTick(now: () => string, ms = 30_000): string {
  const [t, setT] = useState(now());
  useEffect(() => {
    const i = setInterval(() => setT(now()), ms);
    return () => clearInterval(i);
  }, [now, ms]);
  return t;
}

const WHY = [
  { Icon: DoorIcon, title: 'Door-to-door', text: 'From the airport straight to your hotel, apartment or any address in Ljubljana or Bled.' },
  { Icon: SeatsIcon, title: 'Live seat availability', text: 'See when the next van leaves and exactly how many seats are left — full vans disappear.' },
  { Icon: PlateIcon, title: 'Easy to find your van', text: 'Your ticket shows the licence plate and a map to the GoOpti shuttle points, a short walk from arrivals.' },
  { Icon: VanIcon, title: 'Shared or private', text: 'Share the van and pay per seat, or book the whole van just for you and your group.' },
];

function FaqSection() {
  const [topic, setTopic] = useState<FaqTopic>('General');
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="l-section l-faq" id="faq" aria-labelledby="faq-title">
      <div className="wrap">
        <div className="faq-head">
          <h2 id="faq-title">Frequently asked questions</h2>
          <p className="l-lead">Need more information? Here are the answers passengers ask for most.</p>
        </div>
        <div className="faq-tabs" role="tablist" aria-label="FAQ topics">
          {(Object.keys(FAQ) as FaqTopic[]).map((t) => (
            <button key={t} role="tab" type="button" aria-selected={topic === t} onClick={() => { setTopic(t); setOpen(0); }}>{t}</button>
          ))}
        </div>
        <div className="faq-list" role="tabpanel" aria-label={topic}>
          {FAQ[topic].map((f, i) => (
            <div className="faq-item" key={f.q}>
              <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                <span>{f.q}</span><Plus open={open === i} />
              </button>
              {open === i && <p>{f.a}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Landing({ api, now }: { api: PublicApi; now: () => string }) {
  const [step, setStep] = useState<'search' | 'details'>('search');
  const search = useBookingSearch(api, 30_000, step === 'details');
  const nowIso = useTick(now);
  const [paymentsOn, setPaymentsOn] = useState(true);
  useEffect(() => {
    let live = true;
    api.paymentStatus().then((r) => { if (live) setPaymentsOn(r.onlinePaymentsEnabled); }).catch(() => {});
    return () => { live = false; };
  }, [api, search.departures]);
  const shared = search.departures.map((d) => d.sharedFromPrice).filter((x): x is number => x !== null);
  const priv = search.departures.map((d) => d.privatePrice).filter((x): x is number => x !== null);
  const sharedFrom = shared.length ? Math.min(...shared) : null;
  const privateFrom = priv.length ? Math.min(...priv) : null;

  const book = (o: { product?: Product; route?: RouteCode }) => {
    setStep('search');
    if (o.product) search.setProduct(o.product);
    if (o.route) search.setRoute(o.route);
    scrollTo('book');
  };

  return (
    <div className="landing">
      <section className="l-hero" style={{ backgroundImage: `url(${asset('photo-boarding.jpg')})` }}>
        <header className="l-header">
          <div className="wrap">
            <a href="#/" aria-label="GoOpti home"><img src={asset('goopti-logo.png')} alt="GoOpti" className="l-logo" /></a>
            <nav aria-label="Main" className="l-nav">
              <a href="#routes" onClick={(e) => { e.preventDefault(); scrollTo('routes'); }}>Routes</a>
              <a href="#transfers" onClick={(e) => { e.preventDefault(); scrollTo('transfers'); }}>Shared &amp; private</a>
              <a href="#how" onClick={(e) => { e.preventDefault(); scrollTo('how'); }}>How it works</a>
              <a href="#faq" onClick={(e) => { e.preventDefault(); scrollTo('faq'); }}>FAQ</a>
            </nav>
            <button type="button" className="l-outline-btn" onClick={() => scrollTo('book')}>Book a ride</button>
          </div>
        </header>
        <div className="wrap l-hero-grid">
          <div className="l-hero-copy">
            <h1>Your airport transfer</h1>
            <p className="l-hero-sub">From Ljubljana Airport to any address in Ljubljana or Bled.<br />See the next van, pick your seat, done.</p>
            <dl className="l-facts">
              <div><dt>{sharedFrom !== null ? formatEurShort(sharedFrom) : '—'}</dt><dd>shared seat from</dd></div>
              <div><dt>Live</dt><dd>seats left</dd></div>
              <div><dt>2</dt><dd>destinations</dd></div>
              <div className="l-fact-badge"><dt><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" aria-hidden="true"><path d="M12 2l8 3v7c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V5z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></svg>No account</dt><dd>needed</dd></div>
            </dl>
          </div>
          <div className="book-card" id="book">
            <h2 className="book-title">Find your ride</h2>
            <SearchCard search={search} now={nowIso}>
              {!paymentsOn && (
                <p className="notice notice-warn" role="status">Online booking is paused right now. You can buy your ticket at the GoOpti desk in the arrivals hall.</p>
              )}
              {paymentsOn && search.selectedId && step === 'search' && (
                <button type="button" className="btn btn-primary btn-block" disabled={!search.quote} onClick={() => setStep('details')}>Continue</button>
              )}
              {paymentsOn && search.selectedId && step === 'details' && (
                <>
                  <CheckoutForm key={`${search.selectedId}-${search.product}-${search.passengers}`} api={api} departureId={search.selectedId}
                    product={search.product} passengers={search.passengers} quote={search.quote} onRefresh={() => void search.refresh()} />
                  <button type="button" className="link-btn" style={{ color: '#c9d2de' }} onClick={() => setStep('search')}>← Change departure</button>
                </>
              )}
            </SearchCard>
          </div>
        </div>
      </section>

      <main>
        <section className="l-section l-why" aria-labelledby="why-title">
          <div className="wrap">
            <h2 id="why-title">Why passengers pick GoOpti</h2>
            <div className="why-grid">
              {WHY.map(({ Icon, title, text }) => (
                <div key={title} className="why-item"><Icon /><h3>{title}</h3><p>{text}</p></div>
              ))}
            </div>
          </div>
        </section>

        <section className="l-section l-choose" id="transfers" aria-labelledby="choose-title">
          <div className="wrap choose-grid">
            <div className="choose-intro">
              <h2 id="choose-title">Choose shared or private</h2>
              <p className="l-lead">Both options take you door-to-door. Pick what suits your budget and your group.</p>
              <ul className="choose-points">
                <li><DriverIcon /><span><b>Trusted</b> and professional local drivers</span></li>
                <li><CardIcon /><span><b>Pay securely</b> by card, Apple Pay or Google Pay</span></li>
                <li><MailIcon /><span><b>Ticket and invoice</b> straight to your email</span></li>
              </ul>
            </div>
            {([
              { p: 'shared' as const, img: 'photo-shared.jpg', title: 'Shared transfer', sub: 'Travel with fellow passengers', tag: 'Most affordable', tagCls: 'tag-pink',
                from: sharedFrom !== null ? `from ${formatEurShort(sharedFrom)} per seat` : 'per-seat prices', testId: 'shared-from',
                points: [<>For travellers who want the <b>best value for money</b></>, <><b>Pay per seat</b>, share the van with others</>, <><b>Group discount</b> when you book several seats</>] },
              { p: 'private' as const, img: 'photo-private.jpg', title: 'Private transfer', sub: 'The van is entirely yours', tag: 'Most comfortable', tagCls: 'tag-teal',
                from: privateFrom !== null ? `from ${formatEurShort(privateFrom)} per van` : 'one price per van', testId: 'private-from',
                points: [<>Best for <b>families, groups and business travellers</b></>, <><b>Direct</b> to your address, no other stops</>, <><b>One price</b> for the whole van</>] },
            ]).map((c) => (
              <article key={c.p} className="choose-card">
                <img src={asset(c.img)} alt="" />
                <h3>{c.title}</h3>
                <p className="choose-sub">{c.sub}</p>
                <span className={`choose-tag ${c.tagCls}`}>{c.tag}</span>
                <ul>{c.points.map((pt, i) => <li key={i}><Tick /><span>{pt}</span></li>)}</ul>
                <div className="choose-foot">
                  <span className="choose-from" data-testid={c.testId}>{c.from}</span>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => book({ product: c.p })}>Book a {c.p} transfer</button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="l-section l-routes" id="routes" aria-labelledby="routes-title">
          <div className="wrap routes-grid">
            <div>
              <h2 id="routes-title">Where we drive</h2>
              <p className="l-lead">From Ljubljana Airport (LJU) to the address you tell your driver.</p>
              <div className="route-list">
                {ROUTE_CARDS.map((r) => (
                  <button key={r.code} type="button" className="route-row" aria-pressed={search.route === r.code} onClick={() => book({ route: r.code })}>
                    <span className="route-pills"><span>LJU Airport</span>→<span>{r.name}</span></span>
                    <span className="route-desc">{r.desc}</span>
                    <span className="route-go">See departures →</span>
                  </button>
                ))}
              </div>
            </div>
            <img src={asset('van-illustration.png')} alt="GoOpti van" className="routes-van" />
          </div>
        </section>

        <section className="l-section l-how" id="how" aria-labelledby="how-title">
          <div className="wrap">
            <h2 id="how-title">How it works</h2>
            <ol className="how-steps">
              {STEPS.map((s, i) => (
                <li key={s.title}><span className="how-n">{i + 1}</span><h3>{s.title}</h3><p>{s.text}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <FaqSection />

        <section className="l-cta" aria-labelledby="cta-title">
          <div className="wrap cta-grid">
            <div className="cta-card">
              <h2 id="cta-title">Reserve your transfer today</h2>
              <p>Landed at Ljubljana Airport? The next GoOpti van is only a few minutes away.</p>
              <button type="button" className="btn btn-primary" onClick={() => scrollTo('book')}>Book your ride now</button>
            </div>
            <img src={asset('hero-van-terminal.png')} alt="" className="cta-van" aria-hidden="true" />
          </div>
        </section>
      </main>

      <footer className="l-footer">
        <div className="wrap">
          <div className="footer-top">
            <div className="footer-brand">
              <img src={asset('goopti-logo.png')} alt="GoOpti" />
              <p>Door-to-door transfers from Ljubljana Airport to Ljubljana and Bled. Operated by Markun Borut d.o.o.</p>
            </div>
            <div className="footer-cols">
              <div><h3>Transfers</h3>
                <button type="button" onClick={() => book({ product: 'shared' })}>Shared transfer</button>
                <button type="button" onClick={() => book({ product: 'private' })}>Private transfer</button>
                <button type="button" onClick={() => scrollTo('routes')}>Routes</button>
              </div>
              <div><h3>Help</h3>
                <button type="button" onClick={() => scrollTo('faq')}>FAQ</button>
                <button type="button" onClick={() => scrollTo('how')}>How it works</button>
                <a href="#/desk">Staff login</a>
              </div>
            </div>
          </div>
          <div className="footer-bottom"><span>© 2026 GoOpti</span><span>English (EN)</span></div>
        </div>
      </footer>
    </div>
  );
}
