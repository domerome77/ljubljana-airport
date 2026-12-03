// Accepted payment method badges shown under the Pay button.
const CardIcon = () => (
  <svg width="18" height="14" viewBox="0 0 24 18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="1" y="1" width="22" height="16" rx="3" /><path d="M1 6h22" />
  </svg>
);
const McIcon = () => (
  <svg width="22" height="14" viewBox="0 0 30 18" aria-hidden="true">
    <circle cx="11" cy="9" r="8" fill="#eb001b" /><circle cx="19" cy="9" r="8" fill="#f79e1b" fillOpacity=".9" />
  </svg>
);

const METHODS: { label: string; icon?: JSX.Element; style?: React.CSSProperties }[] = [
  { label: 'Credit card', icon: <CardIcon /> },
  { label: 'Visa', style: { color: '#1a1f71', fontStyle: 'italic', fontWeight: 900, letterSpacing: '.02em' } },
  { label: 'Mastercard', icon: <McIcon /> },
  { label: 'Apple Pay' },
  { label: 'Google Pay' },
  { label: 'Revolut Pay' },
];

export function PaymentMethods() {
  return (
    <div className="pay-methods">
      <span className="pay-methods-label">Secure payment · no account needed</span>
      <ul aria-label="Accepted payment methods">
        {METHODS.map((m) => (
          <li key={m.label} style={m.style}>{m.icon}{m.label}</li>
        ))}
      </ul>
    </div>
  );
}
