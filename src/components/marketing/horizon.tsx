/** Original vector artwork, generated once on the server. */
export function Horizon() {
  const ridge = (seed: number, y: number[], jag: number) => {
    const step = 1440 / (y.length - 1);
    return Array.from({ length: 361 }, (_, i) => {
      const x = i * 4,
        k = Math.min(y.length - 2, Math.floor(x / step)),
        t = x / step - k;
      return [
        x,
        Math.round(
          y[k]! * (1 - t) +
            y[k + 1]! * t +
            Math.sin(i * 1.41 + seed) * jag * 0.34 +
            Math.sin(i * 0.53 + seed) * jag * 0.56 +
            Math.sin(i * 2.86 + seed) * jag * 0.18 +
            Math.max(0, Math.min(1, (746 - x) / 180)) *
              Math.max(0, 570 - (y[k]! * (1 - t) + y[k + 1]! * t)) *
              0.8,
        ),
      ];
    });
  };
  const layers = [
    [
      "#c0cfc2",
      ridge(
        3,
        [
          382, 405, 436, 425, 447, 408, 372, 380, 305, 276, 316, 218, 247, 172,
          231, 154, 121,
        ],
        8,
      ),
    ],
    [
      "#96b4aa",
      ridge(
        4,
        [
          415, 436, 448, 464, 466, 445, 429, 381, 393, 337, 352, 293, 290, 242,
          262, 211, 190,
        ],
        6,
      ),
    ],
    [
      "#729992",
      ridge(
        8,
        [
          438, 473, 480, 490, 502, 480, 456, 441, 405, 426, 367, 400, 361, 348,
          285, 307, 234,
        ],
        4,
      ),
    ],
    [
      "#457873",
      ridge(
        12,
        [
          490, 487, 517, 527, 511, 494, 508, 486, 469, 437, 461, 456, 435, 390,
          411, 352, 331,
        ],
        4,
      ),
    ],
    [
      "#255954",
      ridge(
        14,
        [
          495, 532, 561, 557, 564, 541, 537, 523, 540, 510, 519, 490, 491, 473,
          466, 413, 406,
        ],
        3,
      ),
    ],
    [
      "#143f3c",
      ridge(
        17,
        [
          534, 568, 580, 600, 613, 578, 555, 572, 566, 585, 562, 550, 532, 539,
          508, 488, 458,
        ],
        2,
      ),
    ],
  ] as const;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 1440 620"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-full w-full"
    >
      <defs>
        <linearGradient id="haze" x1="0" y1="0" x2=".15" y2="1">
          <stop stopColor="#f9f7ef" stopOpacity="0" />
          <stop offset="1" stopColor="#f8dab0" />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor="#ffcf86" stopOpacity=".72" />
          <stop offset="1" stopColor="#ffdb95" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="veil" x1="0" x2="0.85" y1="0.25" y2=".6">
          <stop stopColor="#faf8f0" />
          <stop offset="1" stopColor="#faf8f0" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sun" x2="0" y2="1">
          <stop stopColor="#f2ac61" />
          <stop offset="1" stopColor="#ffdb94" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".7"
            numOctaves="2"
            stitchTiles="stitch"
          />
        </filter>
      </defs>
      <path fill="url(#haze)" d="M0 0H1440V620H0Z" />
      <ellipse cx="745" cy="338" rx="353" ry="270" fill="url(#glow)" />
      <circle cx="742" cy="314" r="67" fill="url(#sun)" />
      <path
        fill="#fff5d8"
        opacity=".75"
        d="M492 308l147 -4 29 -6 34 4 44 5zM683 332l70 -7 36 2 60 -3 54 6zM1118 126l66 -4 74 -10 51 7 111 6z"
      />
      <path d="M0 0H1440V620H0Z" fill="url(#veil)" opacity=".72" />
      {layers.map(([fill, points], j) => {
        const size =
          j < 2 ? 0 : j === 2 ? 10 : j === 3 ? 22 : j === 4 ? 36 : 82;
        const trees = points
          .map(([x = 0, y = 0], i) => {
            const h = Math.round(
              size *
                (0.18 + ((i * 37 + j * 17) % 41) / 50) *
                (0.14 + 1.12 * Math.pow(Math.abs(x - 650) / 790, 1.65)),
            );
            if (h < 4 || (j === 5 && i % 3 === 0)) return "";
            const w = Math.max(1, Math.round(h * 0.19));
            return (
              "M" +
              x +
              " " +
              (y - h) +
              "l" +
              w +
              " " +
              (h + 4) +
              "h-" +
              w * 2 +
              "Z"
            );
          })
          .join("");
        return (
          <path
            key={fill}
            fill={fill}
            d={"M" + points.join(" ") + "V620H0Z" + trees}
          />
        );
      })}
      <path
        d="M490 620Q519 600 624 591T647 568Q631 563 660 558Q643 563 662 567C771 591 573 590 532 620Z"
        fill="#ebc787"
      />

      <g stroke="#3e6256" strokeWidth="2.1" strokeLinecap="round" fill="none">
        <path d="M675 229q9 -2 15 5q6 -10 15 -10M718 212q7 0 11 4q3 -7 11 -7M649 250q6 -1 10 3q4 -6 11 -6" />
      </g>
      <path
        d="M0 0H1440V620H0Z"
        filter="url(#grain)"
        opacity=".085"
        style={{ mixBlendMode: "multiply" }}
      />
    </svg>
  );
}
