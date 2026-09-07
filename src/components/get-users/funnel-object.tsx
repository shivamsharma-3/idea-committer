'use client';

import * as React from 'react';

/**
 * 3D Floating Conversation Stream for /get-users.
 *
 * A charming, tactile 3D kinetic visualization of:
 * "Turns conversations into users" across the 5 stages:
 * Found -> Contacted -> Replied -> Tried it -> Paying.
 *
 * Architecture & Enhancements:
 * - 5 Distinct 3D Floating Conversation Cards with generous, non-overlapping spacing.
 * - Hardware-affine projected 3D perspective with subpixel typography (zero clipping).
 * - Organic harmonic zero-gravity breathing (cards bob weightlessly in space).
 * - Flowing conversational filaments with live message packets traveling in flight.
 * - Delightful "arrival pings" when message packets land at each milestone card.
 * - Crowned Stage 05 (Paying Customer) with expanding 3D emerald payment ripples
 *   and orbiting sparkle particles.
 * - Correct direct-manipulation drag physics (drag left rotates left) with soft spring return.
 */

type Vec3 = { x: number; y: number; z: number };
type Vec2 = { x: number; y: number; zDepth: number };

interface ConversationCard {
  id: number;
  stageCode: string;
  stageLabel: string;
  channel: string;
  bodyText: string;
  metric?: string;
  baseX: number;
  baseY: number;
  baseZ: number;
  width: number;
  height: number;
  isConverted?: boolean;
  pulsePhase: number;
  pingHighlight: number; // 0 to 1 glow highlight on message arrival
}

interface ChatPacket {
  startCardIdx: number;
  endCardIdx: number;
  progress: number;
  speed: number;
}

interface PaymentRipple {
  x: number;
  y: number;
  z: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface SparkleParticle {
  angle: number;
  speed: number;
  radius: number;
  yOffset: number;
  scale: number;
}

export function FunnelObject({ className }: { className?: string }) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const mouseRef = React.useRef({
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    dragRotY: 0,
    dragRotX: 0,
    baseRotY: 0,
    baseRotX: 0,
    startX: 0,
    startY: 0,
    isDragging: false,
  });

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animId: number;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let time = 0;

    // 5 Distinct Conversation Cards in a spacious, alternating conversation flow
    // Guaranteed non-overlapping 3D coordinates with ample vertical and horizontal clearance
    const CARDS: ConversationCard[] = [
      {
        id: 1,
        stageCode: '01 FOUND',
        stageLabel: 'PROSPECT',
        channel: 'r/SaaS',
        bodyText: 'Still using spreadsheets for users?',
        baseX: 0.30,
        baseY: -0.78,
        baseZ: -0.10,
        width: 0.86,
        height: 0.25,
        pulsePhase: 0,
        pingHighlight: 0,
      },
      {
        id: 2,
        stageCode: '02 CONTACTED',
        stageLabel: 'OUTREACH',
        channel: 'Direct DM',
        bodyText: 'Sent 1-on-1 teardown & solution',
        baseX: -0.30,
        baseY: -0.39,
        baseZ: 0.06,
        width: 0.86,
        height: 0.25,
        pulsePhase: 1.2,
        pingHighlight: 0,
      },
      {
        id: 3,
        stageCode: '03 REPLIED',
        stageLabel: 'DIALOGUE',
        channel: '2-way reply',
        bodyText: '“This solves my biggest pain point”',
        baseX: 0.28,
        baseY: 0.00,
        baseZ: -0.04,
        width: 0.88,
        height: 0.25,
        pulsePhase: 2.4,
        pingHighlight: 0,
      },
      {
        id: 4,
        stageCode: '04 DEMO BOOKED',
        stageLabel: 'DISCOVERY',
        channel: '15m Walkthrough',
        bodyText: 'Call scheduled with office lead',
        metric: 'Discovery call booked · Target 5',
        baseX: -0.28,
        baseY: 0.40,
        baseZ: 0.08,
        width: 0.90,
        height: 0.31,
        pulsePhase: 3.6,
        pingHighlight: 0,
      },
      {
        id: 5,
        stageCode: '05 PAYING',
        stageLabel: 'CONVERTED',
        channel: 'Stripe · Paid',
        bodyText: '✓ First customer locked in',
        metric: '$29 / mo · Committed',
        baseX: 0.18,
        baseY: 0.82,
        baseZ: 0.18,
        width: 0.94,
        height: 0.33,
        isConverted: true,
        pulsePhase: 4.8,
        pingHighlight: 0,
      },
    ];

    // Live message packets traveling along the filaments
    const packets: ChatPacket[] = [
      { startCardIdx: 0, endCardIdx: 1, progress: 0.15, speed: 0.012 },
      { startCardIdx: 1, endCardIdx: 2, progress: 0.45, speed: 0.013 },
      { startCardIdx: 2, endCardIdx: 3, progress: 0.75, speed: 0.011 },
      { startCardIdx: 3, endCardIdx: 4, progress: 0.30, speed: 0.014 },
    ];

    const ripples: PaymentRipple[] = [];
    let lastRippleTime = performance.now();

    // Charming sparkle particles orbiting the paying customer card
    const sparkles: SparkleParticle[] = Array.from({ length: 6 }, (_, i) => ({
      angle: (i / 6) * Math.PI * 2,
      speed: 0.018 + (i % 3) * 0.006,
      radius: 0.45 + (i % 2) * 0.12,
      yOffset: ((i % 3) - 1) * 0.06,
      scale: 0.7 + (i % 3) * 0.3,
    }));

    function handleResize() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(canvas);

    // Natural 3D Drag & Cursor Parallax Handlers
    function handlePointerDown(e: PointerEvent) {
      mouseRef.current.isDragging = true;
      mouseRef.current.startX = e.clientX;
      mouseRef.current.startY = e.clientY;
      mouseRef.current.baseRotY = mouseRef.current.dragRotY;
      mouseRef.current.baseRotX = mouseRef.current.dragRotX;
      canvas?.setPointerCapture?.(e.pointerId);
    }

    function handlePointerMove(e: PointerEvent) {
      if (mouseRef.current.isDragging) {
        const dx = e.clientX - mouseRef.current.startX;
        const dy = e.clientY - mouseRef.current.startY;

        // Direct trackball physics:
        // Dragging left (negative dx) decreases rotY -> rotates the 3D model to the left!
        // Dragging right (positive dx) increases rotY -> rotates the 3D model to the right!
        mouseRef.current.dragRotY = mouseRef.current.baseRotY + dx * 0.0055;
        mouseRef.current.dragRotX = Math.max(-0.35, Math.min(0.40, mouseRef.current.baseRotX - dy * 0.0045));
      } else if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        mouseRef.current.targetX = nx * 0.14;
        mouseRef.current.targetY = ny * 0.10;
      }
    }

    function handlePointerUp(e: PointerEvent) {
      if (mouseRef.current.isDragging) {
        mouseRef.current.isDragging = false;
        try {
          canvas?.releasePointerCapture?.(e.pointerId);
        } catch {
          // Ignored
        }
      }
    }

    canvas.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    // 3D Matrix & Projection Helpers
    function rotate3D(v: Vec3, rx: number, ry: number): Vec3 {
      const cosY = Math.cos(ry);
      const sinY = Math.sin(ry);
      const x1 = v.x * cosY + v.z * sinY;
      const y1 = v.y;
      const z1 = -v.x * sinY + v.z * cosY;

      const cosX = Math.cos(rx);
      const sinX = Math.sin(rx);
      const x2 = x1;
      const y2 = y1 * cosX - z1 * sinX;
      const z2 = y1 * sinX + z1 * cosX;

      return { x: x2, y: y2, z: z2 };
    }

    const CAM_DIST = 3.4;
    const FOV = 2.4;

    function project(v: Vec3): Vec2 {
      const zCam = v.z + CAM_DIST;
      const scale = (FOV / Math.max(0.1, zCam)) * (Math.min(width, height) * 0.68);
      return {
        x: width / 2 + v.x * scale,
        y: height / 2 + v.y * scale,
        zDepth: zCam,
      };
    }

    // Cross-browser rounded rectangle path helper
    function pathRoundedRect(
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      w: number,
      h: number,
      r: number
    ) {
      c.beginPath();
      c.moveTo(x + r, y);
      c.lineTo(x + w - r, y);
      c.quadraticCurveTo(x + w, y, x + w, y + r);
      c.lineTo(x + w, y + h - r);
      c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      c.lineTo(x + r, y + h);
      c.quadraticCurveTo(x, y + h, x, y + h - r);
      c.lineTo(x, y + r);
      c.quadraticCurveTo(x, y, x + r, y);
      c.closePath();
    }

    // Render an immaculately formatted 3D Card with hardware affine projection
    function draw3DCard(
      card: ConversationCard,
      curPos: Vec3,
      camRotX: number,
      camRotY: number,
      isDark: boolean
    ) {
      const hw = card.width / 2;
      const hh = card.height / 2;

      // 4 corners in card local coordinate space
      const cornersLocal: Vec3[] = [
        { x: -hw, y: -hh, z: 0 }, // Top-left
        { x: hw, y: -hh, z: 0 },  // Top-right
        { x: hw, y: hh, z: 0 },   // Bottom-right
        { x: -hw, y: hh, z: 0 },  // Bottom-left
      ];

      // World-space transformed corners
      const projCorners = cornersLocal.map((c) => {
        const world: Vec3 = {
          x: curPos.x + c.x,
          y: curPos.y + c.y,
          z: curPos.z + c.z,
        };
        return project(rotate3D(world, camRotX, camRotY));
      });

      const p0 = projCorners[0];
      const p1 = projCorners[1];
      const p3 = projCorners[3];

      // Local canvas rendering dimensions - generous size for high clarity
      const localW = 264;
      const localH = card.metric ? 92 : 74;

      // Calculate 2D Affine Transformation Matrix from 3D projected corners
      const a = (p1.x - p0.x) / localW;
      const b = (p1.y - p0.y) / localW;
      const c = (p3.x - p0.x) / localH;
      const d = (p3.y - p0.y) / localH;
      const e = p0.x;
      const f = p0.y;

      ctx!.save();
      // Apply device pixel ratio and 3D affine skew
      ctx!.setTransform(dpr * a, dpr * b, dpr * c, dpr * d, dpr * e, dpr * f);

      // Color Palette & Tokens (Ultra-high clarity and contrast)
      const cardBg = card.isConverted
        ? isDark
          ? 'rgba(16, 48, 36, 0.96)'
          : 'rgba(236, 253, 245, 0.98)'
        : isDark
        ? 'rgba(20, 20, 22, 0.95)'
        : 'rgba(255, 255, 255, 0.98)';

      const cardBorder = card.isConverted
        ? isDark
          ? '#34d399'
          : '#059669'
        : card.pingHighlight > 0
        ? isDark
          ? 'rgba(52, 211, 153, 0.90)'
          : 'rgba(5, 150, 105, 0.90)'
        : isDark
        ? 'rgba(255, 255, 255, 0.24)'
        : 'rgba(15, 23, 42, 0.22)';

      const textPrimary = card.isConverted
        ? isDark
          ? '#ffffff'
          : '#064e3b'
        : isDark
        ? '#ffffff'
        : '#0f172a';

      const textMuted = card.isConverted
        ? isDark
          ? '#a7f3d0'
          : '#047857'
        : isDark
        ? '#d1d5db'
        : '#334155';

      const badgeBg = card.isConverted
        ? isDark
          ? 'rgba(52, 211, 153, 0.25)'
          : 'rgba(4, 120, 87, 0.15)'
        : isDark
        ? 'rgba(255, 255, 255, 0.14)'
        : 'rgba(15, 23, 42, 0.08)';

      const sageAccent = isDark ? '#34d399' : '#047857';
      const amberAccent = isDark ? '#fbbf24' : '#b45309';

      // 1. Draw Card Surface & Ambient Shadow
      ctx!.save();
      ctx!.shadowColor = isDark ? 'rgba(0, 0, 0, 0.65)' : 'rgba(15, 23, 42, 0.16)';
      ctx!.shadowBlur = card.isConverted ? 22 : 12;
      ctx!.shadowOffsetY = 8;
      pathRoundedRect(ctx!, 0, 0, localW, localH, 10);
      ctx!.fillStyle = cardBg;
      ctx!.fill();
      ctx!.restore();

      // Card Border with arrival ping illumination
      pathRoundedRect(ctx!, 0, 0, localW, localH, 10);
      ctx!.strokeStyle = cardBorder;
      ctx!.lineWidth = card.isConverted ? 2.2 : card.pingHighlight > 0 ? 1.8 : 1.2;
      ctx!.stroke();

      // 2. Card Header: Step Code & Channel Pill
      ctx!.font = '800 12.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx!.fillStyle = card.isConverted ? sageAccent : amberAccent;
      ctx!.fillText(card.stageCode, 15, 24);

      // Channel Pill
      ctx!.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const channelW = ctx!.measureText(card.channel).width;
      const pillX = localW - channelW - 24;

      pathRoundedRect(ctx!, pillX - 6, 11, channelW + 12, 18, 5);
      ctx!.fillStyle = badgeBg;
      ctx!.fill();
      ctx!.fillStyle = textMuted;
      ctx!.fillText(card.channel, pillX, 24);

      // 3. Card Message Body Text (Bold, high-contrast, crystal clear)
      ctx!.font = `${card.isConverted ? '650' : '550'} 13.5px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx!.fillStyle = textPrimary;
      ctx!.fillText(card.bodyText, 15, 48);

      // 4. Status Metric Tag (if present)
      if (card.metric) {
        ctx!.font = '700 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx!.fillStyle = card.isConverted ? sageAccent : textMuted;
        ctx!.fillText(card.metric, 15, 72);
      }

      ctx!.restore();

      // Fade out any arrival ping highlight
      if (card.pingHighlight > 0) {
        card.pingHighlight = Math.max(0, card.pingHighlight - 0.025);
      }
    }

    function render(now: number) {
      if (!ctx) return;

      time += 0.016;

      // Periodic Ripple Generation from Card 05 (Paying Customer)
      if (now - lastRippleTime > 2200) {
        lastRippleTime = now;
        const payingCard = CARDS[4];
        ripples.push({
          x: payingCard.baseX,
          y: payingCard.baseY + 0.08,
          z: payingCard.baseZ,
          radius: 0.1,
          maxRadius: 0.85,
          alpha: 0.90,
        });
      }

      // Smooth Camera Lerp & Parallax
      mouseRef.current.x += (mouseRef.current.targetX - mouseRef.current.x) * 0.05;
      mouseRef.current.y += (mouseRef.current.targetY - mouseRef.current.y) * 0.05;

      // Soft Spring Return to panoramic isometric angle when released
      if (!mouseRef.current.isDragging) {
        mouseRef.current.dragRotY += (0 - mouseRef.current.dragRotY) * 0.045;
        mouseRef.current.dragRotX += (0 - mouseRef.current.dragRotX) * 0.045;
      }

      // Subtle Harmonic Zero-G Breathing Sway
      const baseSwayY = 0.18 + Math.sin(time * 0.45) * 0.06;
      const basePitchX = 0.16 + Math.cos(time * 0.35) * 0.03;

      const camRotY = baseSwayY + mouseRef.current.x + mouseRef.current.dragRotY;
      const camRotX = basePitchX + mouseRef.current.y + mouseRef.current.dragRotX;

      // Theme detection
      const isDark = document.documentElement.classList.contains('dark');
      const filamentColor = isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(30, 20, 15, 0.13)';
      const filamentActive = isDark ? 'rgba(92, 179, 142, 0.70)' : 'rgba(46, 92, 72, 0.75)';
      const packetColor = isDark ? '#5cb38e' : '#2e5c48';
      const packetHalo = isDark ? 'rgba(92, 179, 142, 0.45)' : 'rgba(46, 92, 72, 0.35)';

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // 1. Calculate dynamic floating position for each card
      const cardPositions: Vec3[] = CARDS.map((c) => {
        // Individual vertical floating wave
        const floatY = Math.sin(time * 1.6 + c.pulsePhase) * 0.026;
        return {
          x: c.baseX,
          y: c.baseY + floatY,
          z: c.baseZ,
        };
      });

      // 2. Draw 3D Connecting Filaments between Cards
      for (let i = 0; i < cardPositions.length - 1; i++) {
        const p1 = project(rotate3D(cardPositions[i], camRotX, camRotY));
        const p2 = project(rotate3D(cardPositions[i + 1], camRotX, camRotY));

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        // Smooth curved bezier connector with lateral bulge
        const midX = (p1.x + p2.x) / 2 + (i % 2 === 0 ? 32 : -32);
        const midY = (p1.y + p2.y) / 2;
        ctx.quadraticCurveTo(midX, midY, p2.x, p2.y);

        ctx.strokeStyle = i === 3 ? filamentActive : filamentColor;
        ctx.lineWidth = i === 3 ? 1.8 : 1.1;
        ctx.setLineDash([3, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 3. Update & Draw Live Message Packets Traveling between Cards
      for (const pkt of packets) {
        pkt.progress += pkt.speed;

        // Arrival event: Trigger a subtle ping highlight when packet reaches destination card
        if (pkt.progress >= 1.0) {
          pkt.progress = 0;
          CARDS[pkt.endCardIdx].pingHighlight = 1.0;
        }

        const p1 = project(rotate3D(cardPositions[pkt.startCardIdx], camRotX, camRotY));
        const p2 = project(rotate3D(cardPositions[pkt.endCardIdx], camRotX, camRotY));

        const t = pkt.progress;
        const midX = (p1.x + p2.x) / 2 + (pkt.startCardIdx % 2 === 0 ? 32 : -32);
        const midY = (p1.y + p2.y) / 2;

        // Quadratic bezier position
        const px = (1 - t) * (1 - t) * p1.x + 2 * (1 - t) * t * midX + t * t * p2.x;
        const py = (1 - t) * (1 - t) * p1.y + 2 * (1 - t) * t * midY + t * t * p2.y;

        // Outer packet aura
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = packetHalo;
        ctx.fill();

        // Core packet dot
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = pkt.endCardIdx === 4 ? (isDark ? '#7ee0b3' : '#1e6648') : packetColor;
        ctx.fill();
      }

      // 4. Update & Draw 3D Payment Ripples around Card 05
      for (let rIdx = ripples.length - 1; rIdx >= 0; rIdx--) {
        const rip = ripples[rIdx];
        rip.radius += 0.011;
        rip.alpha -= 0.016;

        if (rip.alpha <= 0 || rip.radius >= rip.maxRadius) {
          ripples.splice(rIdx, 1);
          continue;
        }

        const segments = 36;
        ctx.beginPath();
        for (let s = 0; s <= segments; s++) {
          const a = (s / segments) * Math.PI * 2;
          const pt3 = rotate3D(
            {
              x: rip.x + Math.cos(a) * rip.radius,
              y: rip.y + Math.sin(a) * rip.radius * 0.35,
              z: rip.z + Math.sin(a) * rip.radius * 0.75,
            },
            camRotX,
            camRotY
          );
          const pt = project(pt3);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.strokeStyle = isDark
          ? `rgba(92, 179, 142, ${rip.alpha * 0.85})`
          : `rgba(46, 92, 72, ${rip.alpha * 0.85})`;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }

      // 5. Update & Draw Charming Orbiting Sparkles around Card 05
      const card5Pos = cardPositions[4];
      for (const spk of sparkles) {
        spk.angle += spk.speed;
        const spark3D = rotate3D(
          {
            x: card5Pos.x + Math.cos(spk.angle) * spk.radius,
            y: card5Pos.y + Math.sin(time * 1.8 + spk.angle) * 0.08 + spk.yOffset,
            z: card5Pos.z + Math.sin(spk.angle) * spk.radius * 0.7,
          },
          camRotX,
          camRotY
        );
        const spkPt = project(spark3D);
        const spkAlpha = 0.4 + Math.sin(time * 3 + spk.angle) * 0.4;

        ctx.save();
        ctx.translate(spkPt.x, spkPt.y);
        ctx.fillStyle = isDark
          ? `rgba(130, 225, 185, ${spkAlpha})`
          : `rgba(46, 92, 72, ${spkAlpha})`;

        // 4-pointed diamond glint
        const sz = 3.5 * spk.scale;
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.6, 0);
        ctx.lineTo(0, sz);
        ctx.lineTo(-sz * 0.6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 6. Draw 3D Cards with Depth Sorting (Back to Front)
      const sortedIndices = CARDS.map((_, i) => i).sort((a, b) => {
        const zA = rotate3D(cardPositions[a], camRotX, camRotY).z;
        const zB = rotate3D(cardPositions[b], camRotX, camRotY).z;
        return zA - zB; // Farthest drawn first
      });

      for (const idx of sortedIndices) {
        draw3DCard(CARDS[idx], cardPositions[idx], camRotX, camRotY, isDark);
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    }

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  return (
    <div className={`relative flex items-center justify-center select-none cursor-grab active:cursor-grabbing ${className}`}>
      <canvas
        ref={canvasRef}
        className="size-full touch-none"
      />
    </div>
  );
}
