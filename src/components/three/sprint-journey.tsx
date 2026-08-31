'use client';

import * as React from 'react';
import * as THREE from 'three';

/**
 * The landing page's 3D scene: a corridor of days.
 *
 * The camera flies forward along a line of thirty-one markers, one per day of
 * a sprint. They are deliberately not abstract decoration - the geometry is
 * the product's argument:
 *
 *   - Early markers are sparse, thin and unlit. Nothing has been built.
 *   - They thicken and gain structure through the middle. The Grind.
 *   - The final quarter turns ochre and the ring closes. Acquisition.
 *   - One marker is missing its ring entirely. That is a missed day, and it
 *     is visible from a long way back, which is the whole point.
 *
 * Scroll position drives the camera. Everything is built from primitives, so
 * there is no model to download, and the whole scene is a few hundred
 * triangles.
 *
 * Gated hard: it does not initialise at all on reduced-motion, on a narrow
 * viewport, or where WebGL is unavailable. The page is fully legible without
 * it - it is the ground behind the content, never the content.
 */

const DAYS = 31;
const SPACING = 3.4;
const FINISH_LINE_FROM = 0.75;
const GRIND_FROM = 0.3;
const MISSED_DAY = 12;

type Palette = {
  background: THREE.Color;
  primary: THREE.Color;
  ochre: THREE.Color;
  ink: THREE.Color;
};

function readPalette(dark: boolean): Palette {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => {
    const raw = style.getPropertyValue(name).trim();
    return new THREE.Color(raw ? `hsl(${raw.replace(/\s+/g, ' ')})` : fallback);
  };

  return {
    background: read('--background', dark ? '#0d0c13' : '#faf7f2'),
    primary: read('--primary', '#1f6b60'),
    ochre: read('--ochre', '#e08b1e'),
    ink: read('--foreground', dark ? '#eeeae2' : '#1c1712'),
  };
}

export function SprintJourney({ className }: { className?: string }) {
  const hostRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    /*
     * The capability check lives here rather than in state.
     *
     * An earlier version gated the host element on a `useState` flag set by a
     * first effect, so the element only existed on the second render. Between
     * Strict Mode's double-invoke and Fast Refresh that left the scene built
     * and then orphaned, with no canvas in the document. Rendering an empty
     * aria-hidden div unconditionally and deciding here removes the whole
     * two-phase dance: one render, one effect, one decision.
     */
    const capable =
      window.innerWidth >= 1024 &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!capable) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      return; // No WebGL. The page is complete without this.
    }

    const isDark = () => document.documentElement.classList.contains('dark');
    let palette = readPalette(isDark());

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(palette.background.getHex(), 0.028);

    const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 200);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';

    // ---- Lighting --------------------------------------------------------
    scene.add(new THREE.AmbientLight(0xffffff, isDark() ? 0.5 : 0.85));

    const key = new THREE.DirectionalLight(0xffffff, isDark() ? 1.1 : 0.9);
    key.position.set(4, 8, 6);
    scene.add(key);

    const rim = new THREE.PointLight(palette.primary.getHex(), isDark() ? 26 : 14, 44);
    rim.position.set(-4, 2, -10);
    scene.add(rim);

    // ---- The corridor of days -------------------------------------------
    const group = new THREE.Group();
    scene.add(group);

    const ringGeo = new THREE.TorusGeometry(1.5, 0.045, 8, 64);
    const plateGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);

    for (let day = 0; day < DAYS; day += 1) {
      const t = day / (DAYS - 1);
      const z = -day * SPACING;

      const isFinish = t >= FINISH_LINE_FROM;
      const isGrind = t >= GRIND_FROM && !isFinish;
      const colour = isFinish ? palette.ochre : palette.primary;

      // The ring for this day. The missed day has none, so the corridor has a
      // visible gap you can see coming.
      if (day !== MISSED_DAY) {
        const material = new THREE.MeshStandardMaterial({
          color: colour,
          emissive: colour,
          // Confidence grows along the corridor: later rings are brighter.
          emissiveIntensity: isDark() ? 0.35 + t * 0.85 : 0.12 + t * 0.4,
          metalness: 0.25,
          roughness: 0.45,
          transparent: true,
          opacity: 0.32 + t * 0.5,
        });

        const ring = new THREE.Mesh(ringGeo, material);
        ring.position.set(0, 0, z);
        // A slow twist along the corridor, so it reads as a path rather than
        // as a stack of identical hoops.
        ring.rotation.z = t * Math.PI * 0.9;
        ring.scale.setScalar(isFinish ? 1.18 : isGrind ? 1 : 0.82);
        group.add(ring);
      }

      // Four markers around each ring. These thicken as the sprint progresses,
      // which is the "you are building something" signal.
      const count = isFinish ? 8 : isGrind ? 6 : 4;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + t * 2.2;
        const radius = 1.5 * (isFinish ? 1.18 : isGrind ? 1 : 0.82);

        const dot = new THREE.Mesh(
          plateGeo,
          new THREE.MeshStandardMaterial({
            color: day === MISSED_DAY ? palette.ink : colour,
            emissive: day === MISSED_DAY ? palette.ink : colour,
            emissiveIntensity: day === MISSED_DAY ? 0.05 : isDark() ? 0.5 + t : 0.2 + t * 0.5,
            transparent: true,
            opacity: day === MISSED_DAY ? 0.16 : 0.45 + t * 0.45,
          }),
        );
        dot.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, z);
        dot.scale.setScalar(0.6 + t * 0.9);
        group.add(dot);
      }
    }

    // ---- Dust ------------------------------------------------------------
    const dustCount = 420;
    const positions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 12;
      positions[i * 3 + 2] = -Math.random() * DAYS * SPACING;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const dust = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: palette.primary,
        size: 0.055,
        transparent: true,
        opacity: isDark() ? 0.55 : 0.35,
        sizeAttenuation: true,
      }),
    );
    scene.add(dust);

    // ---- Camera ----------------------------------------------------------
    const pointer = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };
    let progress = 0;
    let target = 0;

    function onPointerMove(event: PointerEvent) {
      pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointer.y = (event.clientY / window.innerHeight - 0.5) * 2;
    }

    function onScroll() {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      target = max > 0 ? Math.min(1, window.scrollY / max) : 0;
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    function resize() {
      const rect = host!.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      renderer.setSize(rect.width, rect.height, false);
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    // Re-theme without rebuilding the scene.
    const themeWatcher = new MutationObserver(() => {
      palette = readPalette(isDark());
      (scene.fog as THREE.FogExp2).color.copy(palette.background);
    });
    themeWatcher.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    let visible = true;
    const onScreen = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    onScreen.observe(host);

    let frame = 0;
    const started = performance.now();

    function tick() {
      frame = requestAnimationFrame(tick);
      if (!visible || document.hidden) return;

      const elapsed = (performance.now() - started) / 1000;

      // Ease toward the scroll target so the camera glides rather than
      // snapping on every wheel event.
      progress += (target - progress) * 0.06;

      const travel = progress * (DAYS - 3) * SPACING;
      eased.x += (pointer.x - eased.x) * 0.05;
      eased.y += (pointer.y - eased.y) * 0.05;

      camera.position.set(
        eased.x * 0.9 + Math.sin(elapsed * 0.22) * 0.18,
        -eased.y * 0.6 + Math.cos(elapsed * 0.18) * 0.14,
        4 - travel,
      );
      camera.lookAt(0, 0, -travel - 10);

      group.rotation.z = progress * 0.5;
      dust.rotation.z = elapsed * 0.012;

      renderer.render(scene, camera);
    }
    tick();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      onScreen.disconnect();
      themeWatcher.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);

      // Three.js does not free GPU memory on garbage collection.
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) material.forEach((m) => m.dispose());
          else material.dispose();
        }
      });
      renderer.dispose();
      // The element may already be gone if the host was torn down first.
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Always rendered, always empty until the effect decides. The hero has its
  // own gradient ground behind this, so an empty box costs nothing visually.
  return <div ref={hostRef} aria-hidden className={className} />;
}
