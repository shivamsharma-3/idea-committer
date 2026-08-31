'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { DIMENSIONS, DIMENSION_LABELS, type Scores } from '@/lib/scoring';

/**
 * Pentagon chart for the five L1 dimensions.
 *
 * Hand-drawn SVG rather than a charting library: it is five points, it has to
 * be crisp at any size, it has to follow the theme tokens, and pulling in a
 * chart runtime for this would be the single largest thing on the page.
 */

const SIZE = 360;
const HEIGHT = 320;
/**
 * The axis labels sit outside the pentagon and the longest of them
 * ("Commitment history") runs about 105px, so the viewBox is bled out on both
 * sides. Without this the first and fourth labels are clipped by the edge.
 */
const BLEED = 64;
const CX = SIZE / 2;
const CY = 152;
const MAX_R = 104;
const LABEL_R = 128;
const RINGS = [2, 4, 6, 8, 10];

function pointAt(index: number, radius: number): [number, number] {
  const angle = (-90 + index * 72) * (Math.PI / 180);
  return [CX + radius * Math.cos(angle), CY + radius * Math.sin(angle)];
}

function polygon(values: number[]): string {
  return values
    .map((value, index) => {
      const [x, y] = pointAt(index, (Math.max(0, Math.min(10, value)) / 10) * MAX_R);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}

export function RadarPentagon({
  scores,
  lowlight,
}: {
  scores: Scores;
  /** Draws one axis hollow and dimmed. Used to mark a sub-4 warning. */
  lowlight?: keyof Scores | null;
}) {
  const values = DIMENSIONS.map((key) => scores[key]);
  const shape = polygon(values);

  return (
    <svg
      viewBox={`${-BLEED} 0 ${SIZE + BLEED * 2} ${HEIGHT}`}
      className="w-full max-w-[440px]"
      role="img"
      aria-label={DIMENSIONS.map((key) => `${DIMENSION_LABELS[key]} ${scores[key]} out of 10`).join(
        ', ',
      )}
    >
      {/* Rings */}
      {RINGS.map((ring) => (
        <polygon
          key={ring}
          points={polygon([ring, ring, ring, ring, ring])}
          fill="none"
          stroke="currentColor"
          strokeWidth={ring === 10 ? 1 : 0.75}
          className={ring === 10 ? 'text-border' : 'text-border/55'}
        />
      ))}

      {/* Spokes */}
      {DIMENSIONS.map((key, index) => {
        const [x, y] = pointAt(index, MAX_R);
        return (
          <line
            key={key}
            x1={CX}
            y1={CY}
            x2={x}
            y2={y}
            stroke="currentColor"
            strokeWidth={0.75}
            className="text-border/55"
          />
        );
      })}

      {/* The score shape */}
      <motion.polygon
        points={shape}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        style={{ transformOrigin: `${CX}px ${CY}px` }}
        className="fill-primary/[0.14] stroke-primary"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />

      {/* Vertices */}
      {DIMENSIONS.map((key, index) => {
        const [x, y] = pointAt(index, (scores[key] / 10) * MAX_R);
        const hollow = lowlight === key;
        return (
          <circle
            key={key}
            cx={x}
            cy={y}
            r={3}
            className={hollow ? 'fill-background stroke-primary' : 'fill-primary stroke-primary'}
            strokeWidth={1.5}
          />
        );
      })}

      {/* Labels */}
      {DIMENSIONS.map((key, index) => {
        const [x, y] = pointAt(index, LABEL_R);
        const anchor = x < CX - 6 ? 'end' : x > CX + 6 ? 'start' : 'middle';
        const dy = y > CY + 6 ? 12 : y < CY - 6 ? -4 : 4;
        const dimmed = lowlight === key;

        return (
          <text
            key={key}
            x={x}
            y={y + dy}
            textAnchor={anchor}
            className={dimmed ? 'fill-muted-foreground/60' : 'fill-muted-foreground'}
            fontSize="11.5"
          >
            <tspan>{DIMENSION_LABELS[key]}</tspan>
            <tspan
              x={x}
              dy="15"
              className={dimmed ? 'fill-muted-foreground/60' : 'fill-foreground'}
              fontSize="12.5"
              fontWeight={500}
            >
              {scores[key]}
              <tspan className="fill-muted-foreground/70" fontWeight={400}>
                /10
              </tspan>
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}
