/**
 * Cursor plasma trail: a soft, flowing EV-energy smoke that follows the pointer.
 * - One fixed canvas (pointer-events: none), rendered at half resolution so upscaling gives free diffusion.
 * - Pre-rendered radial sprites (green / emerald / cyan) drawn additively; per-frame cost is a few hundred drawImage calls at most.
 * - The render loop only runs while there is something to draw; it stops itself when the trail has faded.
 * - Disabled on touch / coarse pointers and for prefers-reduced-motion. Normal cursor is untouched.
 */
type P = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; grow: number; a: number; s: number };

const PALETTE: Array<[number, number, number]> = [
  [57, 255, 136], // neon green  #39FF88
  [57, 255, 136],
  [0, 214, 143], // emerald     #00D68F
  [0, 214, 143],
  [70, 230, 255], // electric cyan (sparse)
];

function sprite(rgb: [number, number, number]): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.9)`);
  r.addColorStop(0.35, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0.35)`);
  r.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export function initPlasma(): () => void {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!fine || reduce) return () => {};

  const SCALE = 0.5;
  const MAX = 170;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "fx-plasma";
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return () => {};
  }
  const sprites = PALETTE.map(sprite);

  let W = 0;
  let H = 0;
  const resize = () => {
    W = Math.max(1, Math.round(window.innerWidth * SCALE));
    H = Math.max(1, Math.round(window.innerHeight * SCALE));
    canvas.width = W;
    canvas.height = H;
  };
  resize();

  const parts: P[] = [];
  let tx = 0; // raw pointer target
  let ty = 0;
  let sx = 0; // smoothed pointer
  let sy = 0;
  let have = false;
  let active = false; // pointer recently moved
  let lastMove = 0;
  let raf = 0;
  let last = 0;

  const spawn = (x: number, y: number, vx: number, vy: number, speed: number) => {
    if (parts.length >= MAX) parts.shift();
    const s = Math.random() < 0.18 ? 4 : Math.floor(Math.random() * 4);
    const big = Math.random() < 0.4;
    parts.push({
      x: x + (Math.random() - 0.5) * 6,
      y: y + (Math.random() - 0.5) * 6,
      vx: vx * 0.12 + (Math.random() - 0.5) * 0.9,
      vy: vy * 0.12 + (Math.random() - 0.5) * 0.9,
      age: 0,
      life: 45 + Math.random() * 45,
      size: (big ? 9 : 3.5) + Math.random() * (big ? 7 : 3) + Math.min(speed, 40) * 0.1,
      grow: 0.008 + Math.random() * 0.008,
      a: (big ? 0.045 : 0.2) * (0.7 + Math.random() * 0.6),
      s,
    });
  };

  const frame = (now: number) => {
    raf = 0;
    const dt = Math.min(2.5, (now - (last || now)) / 16.67); // normalised to 60fps
    last = now;
    const t = now * 0.0006;

    // smooth the cursor, then lay particles along the segment so fast moves stay continuous
    if (active && have) {
      const px = sx;
      const py = sy;
      sx += (tx - sx) * Math.min(1, 0.32 * dt);
      sy += (ty - sy) * Math.min(1, 0.32 * dt);
      const dx = sx - px;
      const dy = sy - py;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.4) {
        const n = Math.min(5, 1 + Math.floor(dist / 12));
        for (let i = 1; i <= n; i++) {
          const k = i / n;
          spawn((px + dx * k) * SCALE, (py + dy * k) * SCALE, dx * SCALE, dy * SCALE, dist);
        }
      }
      if (now - lastMove > 90) active = false; // stopped: let it fade out
    }

    // fade the previous frame (smoke dissipates), then draw additively
    ctx.globalCompositeOperation = "destination-out";
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) {
        parts.splice(i, 1);
        continue;
      }
      // slow curl-like flow field gives the liquid, swirling motion
      const ang = Math.sin(p.x * 0.021 + t * 2) * 2.4 + Math.cos(p.y * 0.026 - t * 1.6) * 2.4;
      p.vx += Math.cos(ang) * 0.05 * dt;
      p.vy += Math.sin(ang) * 0.05 * dt - 0.006 * dt; // faint upward drift like heat
      p.vx *= 0.965;
      p.vy *= 0.965;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size *= 1 + p.grow * dt;
      const k = 1 - p.age / p.life;
      ctx.globalAlpha = p.a * k * k * (p.age < 6 ? p.age / 6 : 1);
      const sz = p.size;
      ctx.drawImage(sprites[p.s], p.x - sz, p.y - sz, sz * 2, sz * 2);
    }
    ctx.globalAlpha = 1;

    if (parts.length > 0 || active) raf = requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, W, H); // fully idle: zero cost until the next move
  };

  const kick = () => {
    if (!raf && !document.hidden) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    tx = e.clientX;
    ty = e.clientY;
    if (!have) {
      sx = tx;
      sy = ty;
      have = true;
    }
    active = true;
    lastMove = performance.now();
    kick();
  };
  const onLeave = () => {
    active = false;
  };
  const onVis = () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      parts.length = 0;
      ctx.clearRect(0, 0, W, H);
      active = false;
      have = false;
    }
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", onVis);
  document.documentElement.addEventListener("pointerleave", onLeave);
  return () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVis);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    if (raf) cancelAnimationFrame(raf);
    canvas.remove();
  };
}
