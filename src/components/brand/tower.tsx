import { cn } from "cn";

// Katman katman çizilen kule: shvazar.com ve zindan.shvazar.com ile ortak marka çizimi.
const CX = 210;
const BASE_Y = 520;
const LAYER = 7;
const TOP_R = 122;
const WALL_R = 94;
const BODY_LAYERS = 40;

const squash = (r: number) => r * 0.27;
const round = (n: number) => Math.round(n * 10) / 10;

const profile = [
  ...[150, 150, 150, 146, 140, 132, 126, 126],
  ...Array.from({ length: BODY_LAYERS }, (_, i) =>
    round(118 - 30 * Math.sin((Math.PI / 2) * (i / BODY_LAYERS))),
  ),
  ...[90, 95, 102, 110, 116, 120, 122, 122],
];
const topY = BASE_Y - (profile.length - 1) * LAYER;

function merlonPath(center: number, y: number): string {
  const half = (19 * Math.PI) / 180;
  const point = (r: number, angle: number) =>
    `${round(CX + r * Math.cos(angle))} ${round(y + squash(r) * Math.sin(angle))}`;
  const [a, b] = [center - half, center + half];
  return [
    `M${point(TOP_R, a)}`,
    `A${TOP_R} ${round(squash(TOP_R))} 0 0 1 ${point(TOP_R, b)}`,
    `L${point(WALL_R, b)}`,
    `A${WALL_R} ${round(squash(WALL_R))} 0 0 0 ${point(WALL_R, a)}Z`,
  ].join("");
}

// Arkadaki mazgallar önce çizilir ki öndekiler üstlerini örtsün.
const merlons = Array.from(
  { length: 6 },
  (_, i) => ((60 * i + 90) * Math.PI) / 180,
)
  .sort((a, b) => Math.sin(a) - Math.sin(b))
  .flatMap((angle) =>
    Array.from({ length: 8 }, (_, i) => merlonPath(angle, topY - i * LAYER)),
  );

export function Tower({ className }: { className?: string }) {
  return (
    <svg
      viewBox="40 60 340 510"
      aria-hidden="true"
      focusable="false"
      className={cn("block", className)}
    >
      <g
        className="fill-background stroke-foreground dark:stroke-input"
        strokeWidth={1.5}
        strokeLinejoin="round"
      >
        {profile.map((r, i) => (
          <ellipse
            key={i}
            cx={CX}
            cy={BASE_Y - i * LAYER}
            rx={r}
            ry={round(squash(r))}
          />
        ))}
        <ellipse
          cx={CX}
          cy={topY}
          rx={WALL_R}
          ry={round(squash(WALL_R))}
          className="fill-foreground dark:fill-black"
        />
        {merlons.map((d, i) => (
          <path key={i} d={d} />
        ))}
      </g>
      <path
        className="fill-primary"
        d="M183 488v-62a27 27 0 0 1 54 0v62q-27 4-54 0z"
      />
    </svg>
  );
}
