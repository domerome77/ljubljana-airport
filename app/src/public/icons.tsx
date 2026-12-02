// Line icons in the GoOpti style: dark strokes with a pink accent.
const S = { fill: 'none', stroke: '#16202e', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const P = '#ef3181';

export const DoorIcon = () => (
  <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
    <path {...S} d="M12 64V10h26v54M12 64H4M38 64h8" /><path {...S} d="M18 14l14 4v44l-14-2z" />
    <circle cx="28" cy="40" r="1.6" fill="#16202e" />
    <path d="M66 10a10 10 0 0 0-10 10c0 8 10 18 10 18s10-10 10-18a10 10 0 0 0-10-10z" fill={P} /><circle cx="66" cy="20" r="3.6" fill="#fff" />
    <path {...S} strokeDasharray="3 4" d="M66 44c0 8-14 6-14 14s10 6 12 6" />
  </svg>
);
export const SeatsIcon = () => (
  <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
    <rect {...S} x="6" y="20" width="56" height="44" rx="6" />
    {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => <circle key={`${r}${c}`} cx={17 + c * 11} cy={33 + r * 10} r="3.4" fill={r === 0 && c < 2 ? P : 'none'} stroke="#16202e" strokeWidth="2" />))}
    <circle cx="66" cy="18" r="14" fill={P} /><path d="M66 10v8l5 4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);
export const PlateIcon = () => (
  <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
    <rect {...S} x="6" y="30" width="58" height="22" rx="4" /><path d="M6 34v14a4 4 0 0 0 4 4h4V30h-4a4 4 0 0 0-4 4z" fill="#1a47b8" />
    <path {...S} d="M22 41h8M34 41h6M44 41h12" />
    <path d="M70 4l14 5v11c0 9-6 14-14 17-8-3-14-8-14-17V9z" fill={P} /><path d="M64 20l4 4 8-9" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const VanIcon = () => (
  <svg width="88" height="72" viewBox="0 0 88 72" aria-hidden="true">
    <rect x="22" y="4" width="44" height="18" rx="4" fill={P} />
    {[32, 44, 56].map((x) => <g key={x}><circle cx={x} cy="11" r="2.4" fill="#fff" /><path d={`M${x - 4} 18a4 4 0 0 1 8 0`} fill="#fff" /></g>)}
    <path d="M40 22l4 5 4-5" fill={P} />
    <path {...S} d="M8 58V40c0-4 3-8 8-8h42c5 0 9 3 12 7l8 9c2 2 3 4 3 7v3H8z" /><path {...S} d="M16 38h12v8H16zM34 38h12v8H34zM52 38h10l5 8H52z" />
    <circle cx="24" cy="60" r="6" fill="#fff" stroke="#16202e" strokeWidth="2.2" /><circle cx="66" cy="60" r="6" fill="#fff" stroke="#16202e" strokeWidth="2.2" />
  </svg>
);
export const Tick = ({ color = '#0b9e8f' }: { color?: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
);
export const DriverIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="#16202e" aria-hidden="true"><circle cx="12" cy="7" r="4" /><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8z" /></svg>
);
export const CardIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="#16202e" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2.5" /><rect x="2" y="9" width="20" height="2.5" fill="#fff" /></svg>
);
export const MailIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#16202e" /><path d="M7 12.5l3.2 3L17 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const Plus = ({ open }: { open: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" stroke={P} strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M2 8h12" />{!open && <path d="M8 2v12" />}</svg>
);
