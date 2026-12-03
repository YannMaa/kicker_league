/** Rein dekorativ: Schnee und Lichterkette. Blockiert keine Klicks, wird nicht gedruckt. */
const FLAKES = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: -((i * 1.7) % 14),
  duration: 11 + ((i * 3) % 9),
  size: 8 + ((i * 5) % 9),
}));

export function Snow() {
  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden print:hidden" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="flake"
          style={{ left: `${f.left}%`, fontSize: f.size, animationDelay: `${f.delay}s`, animationDuration: `${f.duration}s` }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

export function Lights() {
  const colors = ['#ef4444', '#fde047', '#22c55e', '#60a5fa'];
  return (
    <div className="pointer-events-none absolute inset-x-3 top-full flex justify-between print:hidden" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <span
          key={i}
          className="bulb"
          style={{ background: colors[i % 4], color: colors[i % 4], animationDelay: `${(i % 4) * 0.4}s` }}
        />
      ))}
    </div>
  );
}

export function SantaHat() {
  return (
    <svg viewBox="0 0 24 20" className="pointer-events-none absolute -left-1 -top-2 w-6 -rotate-[18deg]" aria-hidden="true">
      <path d="M3 15 C6 4 13 1 21 8 L17 15 Z" fill="#dc2626" />
      <rect x="2" y="13.5" width="17" height="4.5" rx="2.2" fill="#fff" />
      <circle cx="21" cy="9" r="3" fill="#fff" />
    </svg>
  );
}
