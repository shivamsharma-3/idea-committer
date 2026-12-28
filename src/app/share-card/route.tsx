import { ImageResponse } from 'next/og';
import { Outlines, flourish } from '@/components/brand/outlines';

export const dynamic = 'force-static';
export function GET() {
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        color: '#f6f1e6',
        background: '#101d25',
      }}
    >
      <svg viewBox="-4 -8 582 159" width="732" height="200" fill="#edc582">
        {Outlines({ paper: '#f6f1e6' }).props.children}
        <path d={flourish} />
      </svg>
      <div style={{ display: 'flex', marginTop: 50, fontSize: 46, letterSpacing: -1 }}>
        Give your idea a launch date.
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
