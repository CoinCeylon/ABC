// The ABC logo: an anchor (the trusted buyer) built from ten pieces (the ten lots of an invoice).
// The same drawing is in docs/logo/abc-logo.svg; app/icon.svg is redrawn on a 16-pixel grid for browser tabs.
const PIECES = [
  [1, 1], [2, 1], [3, 1],
  [2, 2],
  [0, 3], [2, 3], [4, 3],
  [1, 4], [3, 4],
];
const at = (n: number) => 7 + n * 10.3;

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0F766E" />
      <circle cx="32" cy="11.4" r="4.4" fill="#5EEAD4" />
      {PIECES.map(([column, row]) => (
        <rect key={`${column}-${row}`} x={at(column)} y={at(row)} width="8.8" height="8.8" rx="2" fill="#fff" />
      ))}
    </svg>
  );
}
