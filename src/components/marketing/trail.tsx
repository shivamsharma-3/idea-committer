/** A landscape for the sample hiking newsletter. Fixed coordinates keep the
 * tree line consistent across server rendering and client navigation. */
export function Trail() {
  return (
    <svg viewBox="0 0 480 160" className="block w-full" aria-hidden="true">
      <defs>
        <linearGradient id="trail-sky" x2="0" y2="1">
          <stop stopColor="#c2d7cf" />
          <stop offset=".75" stopColor="#fff1cc" />
        </linearGradient>
        <linearGradient id="trail-water" x2="0" y2="1">
          <stop stopColor="#f7e5b2" />
          <stop offset="1" stopColor="#8fb6ac" />
        </linearGradient>
        <filter id="trail-grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".78"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <path
          id="fir"
          d="M0 0l-2.8 12 1.6-.6-3.7 9.3 2.7-1.2-4.7 10.3 3.7-1.6-5.6 11 5-1.7-7 11.5 9.4-2V55h2.6v-8l9 2.1-6-10.8 4.5 1.3L3 27l3.6 1.4L2 18.8l3 1.5L1.4 11l1.4.6Z"
        />
      </defs>
      <path fill="url(#trail-sky)" d="M0 0h480v160H0z" />
      <circle cx="316" cy="58" r="34" fill="#f5b360" />
      <g fill="#fff9dc" opacity=".78">
        <path d="M0 42l44-1q21-7 31-2 16-2 21 2l71 3H0zm214-1 64-3 10-1 41 3zm75 26 71-6 22 1 15-3 83-1v9z" />
      </g>
      <path
        fill="#a6bbb0"
        d="M0 74l57-17 68 18 31-7 50 11 33-9 11 3 27-10 13 7 9-1 23 9 22-6 20-14 23 3 38-22 55 6v115H0Z"
      />
      <path
        fill="#789f94"
        d="M0 53l35-10 32 8 36-13 15 9 9-2 42 25 25 3 45 21 17-3 17 5 49-15 25 2 40-25 26 6 38-19 29 8v107H0Z"
      />
      <path
        fill="#e4e4c9"
        d="M64 52l39-14 15 9 9-2 27 16-27-11-6 6-22-12-11 9 2-5zm302 19 21-13 26 6-15 1-10-3z"
      />
      <path fill="#517f76" d="M0 52q66 5 122 33l35 3 42 12 39 5 67-9 46-10 79-20 50-26v120H0Z" />
      <path fill="url(#trail-water)" d="M106 103h279v57H106z" />
      <path
        fill="#ffedbf"
        d="M266 108h66l-40 2zm-34 6 72-2-22 3zm-34 10 63-3 18 2zm54-6 29-1 55 1zm-19 15 88-2-41 3z"
      />
      <path
        fill="#31655e"
        d="M0 54q42 6 107 39l72 13 45 6-53 6 58 13 29 29H0zm480 5-68 22-45 21-50 8 58 7-46 13-59 14-16 16h226z"
      />
      {[1, 2].map((layer) => (
        <g key={layer} fill={layer === 1 ? '#31655e' : '#174942'}>
          {Array.from({ length: 74 }, (_, i) => {
            const x = (i * 17 + layer * 3) % 183;
            const size = (0.28 + ((i * 31) % 19) / 22) * (1 - x / 208) * layer;
            return (
              <use
                key={i}
                href="#fir"
                transform={`translate(${i % 2 ? x : 480 - x} ${56 + x * 0.31 + layer * 12 - size * 50 + (i % 2 ? 3 : 10)}) scale(${size})`}
              />
            );
          })}
          {layer === 2 && <path d="M0 68q69 47 150 59l91 33H0zm480 21-93 27-45 21-96 23h234z" />}
        </g>
      ))}
      <g fill="none" stroke="#224d49" strokeWidth="1.5" strokeLinecap="round">
        <path d="M187 32q6-1 10 4 5-7 11-7m-35 15q5-1 8 3 3-5 7-5m27 6q5-1 7 2 3-4 7-4" />
      </g>
      <path
        d="M0 0h480v160H0z"
        filter="url(#trail-grain)"
        opacity=".32"
        style={{ mixBlendMode: 'multiply' }}
      />
    </svg>
  );
}
