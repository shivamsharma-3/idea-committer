export const flourish = 'M37 78C73 5 181 88 269 26C202 99 86 19 37 78Z';
export function Outlines({
  mask,
  paperClass,
  paper,
}: {
  mask?: (key: string) => string;
  paperClass?: string;
  paper?: string;
}) {
  return (
    <>
      <path
        mask={mask?.('oval')}
        d="M67 4C97 4 111 24 109 52C107 87 79 116 47 116C17 116 -1 94 1 66C3 34 31 4 67 4ZM67 9C42 9 24 40 23 74C22 96 32 110 47 110C72 110 86 80 87 49C88 25 84 9 67 9Z"
      />
      <path
        mask={mask?.('first')}
        d="M95 141C103 138 107 129 111 111L124 46C129 16 149 -5 176 6L168 21C155 -1 148 12 142 48L132 105Q127 139 95 143Z"
      />
      <path
        mask={mask?.('second')}
        d="M136 141C144 138 149 129 153 111L164 48C171 10 188 -5 215 4L208 19C195 0 189 14 182 48L172 105Q167 139 136 143Z"
      />
      <g className={paperClass} fill={paper}>
        <path d="M219 6H263C323 6 318 72 256 72H242L238 94Q235 110 248 112V114H201V112Q214 109 217 94L229 26Q232 11 219 8ZM253 11L243 67H254C288 67 292 11 263 11Z" />
        <path
          transform="translate(309 114)"
          d="M2 -55C17 -80 62 -81 62 -50V-15Q62 -6 69 -8C65 3 48 7 44 -7C28 8 1 4 1 -14C1 -31 21 -32 44 -40V-48C44 -68 28 -71 4 -52ZM44 -35C33 -30 20 -28 20 -16C20 -5 35 -4 44 -13Z"
        />
        <path
          transform="translate(379 114)"
          d="M0 -66L23 -74V-62C37 -84 74 -74 74 -40C74 -14 54 7 23 0V17Q23 26 30 31H0Q5 25 5 17V-50Q5 -60 0 -64ZM23 -55V-15C23 -1 54 4 54 -36Q54 -81 23 -55Z"
        />
        <path
          transform="translate(458 114)"
          d="M62 -40H19C18 -10 41 -2 61 -22L63 -21C48 15 0 6 0 -35C0 -79 63 -92 62 -40ZM19 -45H44Q44 -69 33 -69Q20 -69 19 -45Z"
        />
        <path
          transform="translate(524 114)"
          d="M0 -66L23 -74V-54Q31 -75 49 -74L46 -54Q32 -61 23 -46V-17Q23 -5 30 0H0Q5 -5 5 -17V-50Q5 -60 0 -64Z"
        />
      </g>
    </>
  );
}
