/**
 * Cursor interaction engine. One passive pointermove listener, throttled with rAF.
 * Everything is driven by data attributes so components stay declarative:
 *   [data-glow]      -> --mx/--my (cursor position inside the element) for border + inner light
 *   [data-tilt]      -> --rx/--ry (subtle 3D tilt) and --px/--py (-1..1, drives inner content parallax)
 *   [data-magnetic]  -> translate toward the cursor (a few px)
 *   [data-wordmark]  -> --wx/--wy for the footer wordmark light
 *   [data-parallax]  -> `translate` by data-depth (px) following the cursor
 *   [data-tip]       -> floating tooltip (text read live from the attribute)
 * Plus fixed layers (#fx-spot, #fx-grid, #fx-tip) that follow the cursor.
 * Disabled on touch / coarse pointers and when the user prefers reduced motion.
 */
export function initFx(): () => void {
  const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!fine || reduce) return () => {};

  const root = document.documentElement;
  root.dataset.fx = "on";
  const spot = document.getElementById("fx-spot");
  const grid = document.getElementById("fx-grid");
  const tip = document.getElementById("fx-tip");

  let last: PointerEvent | null = null;
  let raf = 0;
  let tilt: HTMLElement | null = null;
  let mag: HTMLElement | null = null;

  const resetTilt = (el: HTMLElement) => {
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--px", "0");
    el.style.setProperty("--py", "0");
  };

  const hideTip = () => tip?.classList.remove("on");
  const placeTip = (x: number, y: number, text: string) => {
    if (!tip) return;
    if (tip.textContent !== text) tip.textContent = text;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let tx = x + 16;
    let ty = y + 18;
    if (tx + w > window.innerWidth - 8) tx = x - w - 16;
    if (ty + h > window.innerHeight - 8) ty = y - h - 14;
    tip.style.transform = `translate3d(${Math.max(8, tx)}px, ${Math.max(8, ty)}px, 0)`;
    tip.classList.add("on");
  };

  const frame = () => {
    raf = 0;
    const e = last;
    if (!e) return;
    const x = e.clientX;
    const y = e.clientY;
    if (spot) {
      spot.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      spot.style.opacity = "1";
    }
    if (grid) {
      grid.style.setProperty("--cx", `${x}px`);
      grid.style.setProperty("--cy", `${y}px`);
    }

    const t = e.target instanceof Element ? e.target : null;

    const glow = t?.closest<HTMLElement>("[data-glow]");
    if (glow) {
      const r = glow.getBoundingClientRect();
      glow.style.setProperty("--mx", `${x - r.left}px`);
      glow.style.setProperty("--my", `${y - r.top}px`);
    }

    const tl = t?.closest<HTMLElement>("[data-tilt]") ?? null;
    if (tilt && tilt !== tl) resetTilt(tilt);
    tilt = tl;
    if (tl) {
      const r = tl.getBoundingClientRect();
      const px = (x - r.left) / r.width - 0.5;
      const py = (y - r.top) / r.height - 0.5;
      tl.style.setProperty("--ry", `${(px * 6).toFixed(2)}deg`);
      tl.style.setProperty("--rx", `${(-py * 6).toFixed(2)}deg`);
      tl.style.setProperty("--px", (px * 2).toFixed(3));
      tl.style.setProperty("--py", (py * 2).toFixed(3));
    }

    const mg = t?.closest<HTMLElement>("[data-magnetic]") ?? null;
    if (mag && mag !== mg) mag.style.translate = "0 0";
    mag = mg;
    if (mg) {
      const r = mg.getBoundingClientRect();
      const dx = (x - (r.left + r.width / 2)) / r.width;
      const dy = (y - (r.top + r.height / 2)) / r.height;
      mg.style.translate = `${(dx * 8).toFixed(1)}px ${(dy * 6).toFixed(1)}px`;
    }

    const wm = t?.closest<HTMLElement>("[data-wordmark]");
    if (wm) {
      const r = wm.getBoundingClientRect();
      wm.style.setProperty("--wx", `${x - r.left}px`);
      wm.style.setProperty("--wy", `${y - r.top}px`);
    }

    const tp = t?.closest<HTMLElement>("[data-tip]");
    if (tp && tp.dataset.tip) placeTip(x, y, tp.dataset.tip);
    else hideTip();

    const nx = x / window.innerWidth - 0.5;
    const ny = y / window.innerHeight - 0.5;
    document.querySelectorAll<HTMLElement>("[data-parallax]").forEach((el) => {
      const d = Number(el.dataset.depth || 12);
      el.style.translate = `${(nx * d).toFixed(1)}px ${(ny * d * 0.7).toFixed(1)}px`;
    });
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    last = e;
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const onLeave = () => {
    if (spot) spot.style.opacity = "0";
    if (tilt) resetTilt(tilt);
    if (mag) mag.style.translate = "0 0";
    hideTip();
  };
  // keyboard users get the same tooltips on focus
  const onFocusIn = (e: FocusEvent) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tip]") : null;
    if (!el || !el.dataset.tip || !el.matches(":focus-visible")) return;
    const r = el.getBoundingClientRect();
    placeTip(r.left + r.width / 2, r.top, el.dataset.tip);
  };

  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("scroll", hideTip, { passive: true });
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", hideTip);
  document.documentElement.addEventListener("pointerleave", onLeave);
  return () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("scroll", hideTip);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("focusout", hideTip);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    if (raf) cancelAnimationFrame(raf);
    delete root.dataset.fx;
  };
}

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
