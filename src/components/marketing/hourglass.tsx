'use client';

import { useEffect, useRef } from 'react';
import { createInstrument } from './instrument';

export function Hourglass() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const context = target.getContext('2d');
    if (!context) return;
    const paint = createInstrument(context);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const root = document.documentElement;
    let frame = 0,
      last = 0,
      active = false;
    let x = 0,
      y = 0,
      tx = 0,
      ty = 0;
    let elapsed = 0;
    const draw = () => paint(elapsed, x, y, root.classList.contains('dark'));
    function animate(now: number) {
      const dt = last ? Math.min(0.06, (now - last) / 1000) : 0;
      last = now;
      const rate = 1 - Math.exp(-dt * 5);
      x += (tx - x) * rate;
      y += (ty - y) * rate;
      elapsed += dt;
      draw();
      frame = requestAnimationFrame(animate);
    }
    function sync() {
      cancelAnimationFrame(frame);
      last = 0;
      if (reduced.matches) tx = ty = x = y = 0;
      if (!active || document.hidden) return;
      draw();
      if (!reduced.matches) frame = requestAnimationFrame(animate);
    }
    function move(e: PointerEvent) {
      if (!active || reduced.matches || e.pointerType === 'touch') return;
      tx = (2 * e.clientX) / window.innerWidth - 1;
      ty = (2 * e.clientY) / window.innerHeight - 1;
    }
    function reset() {
      tx = ty = 0;
    }
    const size = new ResizeObserver(([entry]) => {
      if (!entry?.contentRect.width) return;
      const dpr = Math.min(window.devicePixelRatio, 2);
      target.width = Math.round(entry.contentRect.width * dpr);
      target.height = Math.round(entry.contentRect.height * dpr);
      context.setTransform(
        target.width / 560,
        0,
        0,
        target.height / 500,
        target.width / 2,
        target.height / 2,
      );
      sync();
    });
    const visibility = new IntersectionObserver(([entry]) => {
      active = !!entry?.isIntersecting;
      sync();
    });
    const theme = new MutationObserver(sync);
    size.observe(target);
    visibility.observe(target);
    theme.observe(root, { attributes: true, attributeFilter: ['class'] });
    reduced.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pointermove', move, { passive: true });
    document.documentElement.addEventListener('pointerleave', reset);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      visibility.disconnect();
      theme.disconnect();
      reduced.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', reset);
    };
  }, []);

  return (
    <div
      className="relative mx-auto aspect-[1.12] w-full max-w-[clamp(34rem,38vw,40rem)] select-none text-primary"
      data-hero-object
    >
      <canvas ref={canvas} aria-hidden="true" className="block h-full w-full" />
    </div>
  );
}
