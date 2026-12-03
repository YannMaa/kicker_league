import { segments } from '../lib/advent';

const R = 100;
const point = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
};
export const prizeLabel = (bonus: number) => bonus.toFixed(1);

/** Glücksrad: Feldgröße = Gewinnchance. Der Zeiger sitzt fest oben, das Rad dreht sich. */
export function Wheel({ rotation, spinning }: { rotation: number; spinning: boolean }) {
  return (
    <div className="relative mx-auto w-full max-w-[17rem]">
      <svg viewBox="-110 -114 220 224" className="w-full" role="img" aria-label="Wheel of fortune">
        <g
          style={{
            transform: `rotate(${rotation}deg)`,
            transition: spinning ? 'transform 4.5s cubic-bezier(0.12, 0.7, 0.1, 1)' : 'none',
          }}
        >
          <circle r={R + 7} fill="#7f5a12" />
          {segments().map((s) => {
            const [x1, y1] = point(s.start, R);
            const [x2, y2] = point(s.end, R);
            const mid = (s.start + s.end) / 2;
            return (
              <g key={s.bonus}>
                <path
                  d={`M0 0 L${x1} ${y1} A${R} ${R} 0 ${s.end - s.start > 180 ? 1 : 0} 1 ${x2} ${y2} Z`}
                  fill={s.color}
                  stroke="#fde68a"
                  strokeWidth={1}
                />
                <text
                  transform={`rotate(${mid}) translate(0 ${-R * 0.74})`}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#fff"
                  fontSize={s.chance < 8 ? 11 : 17}
                  className="font-score"
                >
                  {s.bonus === 1 ? '★1.0' : prizeLabel(s.bonus)}
                </text>
              </g>
            );
          })}
          {/* Lämpchen auf dem Rand */}
          {Array.from({ length: 20 }, (_, i) => {
            const [x, y] = point(i * 18, R + 3.5);
            return <circle key={i} cx={x} cy={y} r={2} fill={i % 2 ? '#fff' : '#fde047'} />;
          })}
        </g>
        <circle r={17} fill="#fff" stroke="#111" strokeWidth={2} />
        <text textAnchor="middle" dominantBaseline="central" fontSize={18}>
          ⚽
        </text>
        <path d="M-10 -112 L10 -112 L0 -90 Z" fill="#fde047" stroke="#111" strokeWidth={2} />
      </svg>
    </div>
  );
}
