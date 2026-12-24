// A new shoot growing through an unfinished brick wall.
export function Garden() {
  return (
    <svg viewBox="0 0 420 210" aria-hidden className="w-full text-primary">
      <defs>
        <pattern id="flecks" width="7" height="7" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r=".8" fill="currentColor" opacity=".28" />
        </pattern>
      </defs>
      <circle cx="252" cy="100" r="84" fill="#e6b55f" opacity=".43" />
      <path
        d="M22 139Q63 134 94 114T184 102T274 119T370 98L401 123V184H22"
        fill="currentColor"
        opacity=".09"
      />
      <path
        d="M12 167Q88 110 166 140T313 142Q366 112 400 112V182H12"
        fill="currentColor"
        opacity=".13"
      />
      <path d="M27 145Q80 99 145 122L132 167H28Z" fill="url(#flecks)" />
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M43 68q9 -2 14 6q4 -9 13 -9M84 47q6 -1 11 5q3 -8 11 -8m215 27q10 -1 14 5q4 -9 13 -9m-6 20q6 -1 9 4q3 -6 10 -6" />
        <path d="M13 185h391m-344 8h85m137 2h70m-166 6h52" />
      </g>
      {[
        [37, 156, 73],
        [114, 156, 73],
        [191, 156, 57],
        [252, 156, 72],
        [328, 156, 53],
        [61, 125, 69],
        [134, 125, 42],
        [247, 125, 48],
        [299, 125, 63],
        [83, 94, 61],
        [312, 94, 35],
      ].map(([x, y, w], i) => (
        <g key={i}>
          <rect
            x={x}
            y={y}
            width={w}
            height="27"
            rx="4"
            fill={['#af6d50', '#cb8b69', '#b77552', '#d29e7b'][i % 4]}
            opacity=".87"
          />
          <path
            d={`M${x! + 4} ${y! + 22}h${w! - 8}`}
            stroke="#814734"
            strokeWidth="3"
            strokeLinecap="round"
            opacity=".26"
          />
          <rect x={x} y={y} width={w} height="26" rx="4" fill="url(#flecks)" />
        </g>
      ))}
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <path
          d="M210 155Q213 117 205 93T211 35M210 135Q229 99 258 97m-50 16Q195 93 168 91"
          strokeWidth="4"
        />
        <path d="M202 83Q173 68 156 63m47 9q20 -20 44 -20" strokeWidth="3" />
      </g>
      <g fill="currentColor">
        <path d="M211 46Q195 12 227 4Q235 32 211 46" />
        <path d="M202 84Q145 86 137 42Q187 38 202 84" />
        <path d="M208 76Q221 28 277 36Q256 79 208 76" />
        <path d="M195 104Q160 112 151 83Q182 77 195 104" />
        <path d="M219 119Q230 77 285 79Q270 121 219 119" />
      </g>
      <g stroke="#c9d9bf" strokeWidth="1.6" fill="none" strokeLinecap="round">
        <path d="M210 73q22 -22 52 -31m-64 39q-16 -21 -51 -34m77 68q20 -18 47 -29m-58 -49l10 -25m-34 89l-31 -14" />
      </g>
      <path
        fill="currentColor"
        d="M47 185Q24 181 23 164Q39 166 47 185Q41 166 54 150L52 185M368 185Q358 164 365 149Q377 162 374 180Q382 154 401 155Q396 177 376 185"
      />
    </svg>
  );
}
