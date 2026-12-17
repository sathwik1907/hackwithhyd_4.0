/* ==========================================================================
   resolve.iq AI — Centralized Apple Window Morphing & Motion System (Motion.dev)
   ========================================================================== */

let motionLib = null;

async function loadMotion() {
  if (motionLib) return motionLib;
  try {
    motionLib = await import("https://cdn.jsdelivr.net/npm/motion@11.15.0/+esm");
  } catch (_) {
    motionLib = null;
  }
  return motionLib;
}

export const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const SPRING_CONFIGS = {
  morph: { type: "spring", stiffness: 330, damping: 30, mass: 0.86 },
  popover: { type: "spring", stiffness: 390, damping: 32, mass: 0.8 },
  chat: { type: "spring", stiffness: 300, damping: 29, mass: 0.92 },
  navPill: { type: "spring", stiffness: 420, damping: 34, mass: 0.75 },
};

export const MOTION_VARIANTS = {
  pageEnter: { opacity: [0, 1], y: [8, 0], scale: [0.992, 1] },
  pageExit: { opacity: [1, 0], y: [0, -6], scale: [1, 0.99] },
  modalBackdropOpen: { opacity: [0, 1] },
  modalBackdropClose: { opacity: [1, 0] },
  scrimOpen: { opacity: [0, 1] },
  scrimClose: { opacity: [1, 0] },
  staggerChild: { opacity: [0, 1], y: [6, 0] },
  durations: {
    micro: 0.14,
    hover: 0.18,
    popoverClose: 0.18,
    modalClose: 0.21,
    page: 0.26,
    chart: 0.48,
  },
  easeApple: [0.22, 1, 0.36, 1],
  easeOutFast: [0.32, 0, 0.67, 0],
};

export const SHARED_IDS = {
  NAV_PILL: "main-nav-active-pill",
  CHAT_WINDOW: "resolveiq-chat-surface",
  SEARCH_OVERLAY: "resolveiq-search-surface",
  DETAIL_SURFACE: "resolveiq-incident-detail",
  METRIC_SURFACE: "resolveiq-metric-drilldown",
};

function getNumericRadius(el) {
  if (!el) return 14;
  const r = parseFloat(window.getComputedStyle(el).borderRadius || "14");
  return Number.isNaN(r) ? 14 : r;
}

function setBackgroundInert(active) {
  const header = document.querySelector("body > header");
  const main = document.querySelector("body > main");
  [header, main].forEach((node) => {
    if (!node) return;
    if ("inert" in node) node.inert = active;
  });
  document.body.style.overflow = active ? "hidden" : "";
}

/**
 * Computes anchored viewport position right below `triggerEl`, clamped inside viewport.
 */
export function positionPopoverFromTrigger(triggerEl, popoverEl, align = "right", offset = 10) {
  if (!triggerEl || !popoverEl) return;
  const trig = triggerEl.getBoundingClientRect();
  const rect = popoverEl.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 12;

  let left = align === "left" ? trig.left : trig.right - rect.width;
  left = Math.max(margin, Math.min(left, vw - rect.width - margin));

  let top = trig.bottom + offset;
  if (top + rect.height > vh - margin && trig.top - rect.height - offset >= margin) {
    top = trig.top - rect.height - offset;
  } else {
    top = Math.max(margin, Math.min(top, vh - rect.height - margin));
  }

  popoverEl.style.position = "fixed";
  popoverEl.style.left = `${Math.round(left)}px`;
  popoverEl.style.top = `${Math.round(top)}px`;
  popoverEl.style.right = "auto";
  popoverEl.style.bottom = "auto";
}

/**
 * Runs FLIP morph animation between `sourceEl` and `targetEl`.
 */
async function runFlipIn(sourceEl, targetEl, springCfg, targetOpacity = 1) {
  if (!targetEl) return;
  if (prefersReducedMotion()) {
    targetEl.style.opacity = String(targetOpacity);
    return;
  }
  const m = await loadMotion();

  if (sourceEl && typeof sourceEl.getBoundingClientRect === "function") {
    const srcRect = sourceEl.getBoundingClientRect();
    const dstRect = targetEl.getBoundingClientRect();
    if (srcRect.width > 0 && dstRect.width > 0) {
      const dx = srcRect.left + srcRect.width / 2 - (dstRect.left + dstRect.width / 2);
      const dy = srcRect.top + srcRect.height / 2 - (dstRect.top + dstRect.height / 2);
      const sx = Math.max(0.12, Math.min(1, srcRect.width / dstRect.width));
      const sy = Math.max(0.12, Math.min(1, srcRect.height / dstRect.height));
      const srcRadius = getNumericRadius(sourceEl);
      const dstRadius = getNumericRadius(targetEl);

      targetEl.style.transformOrigin = "center center";
      targetEl.style.willChange = "transform, opacity, border-radius";

      if (m?.animate) {
        m.animate(
          targetEl,
          {
            x: [dx, 0],
            y: [dy, 0],
            scaleX: [sx, 1],
            scaleY: [sy, 1],
            borderRadius: [`${srcRadius}px`, `${dstRadius}px`],
            opacity: [0.32, targetOpacity],
          },
          springCfg
        );
      } else {
        targetEl.animate(
          [
            {
              transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
              borderRadius: `${srcRadius}px`,
              opacity: 0.32,
            },
            {
              transform: "translate3d(0, 0, 0) scale(1, 1)",
              borderRadius: `${dstRadius}px`,
              opacity: targetOpacity,
            },
          ],
          { duration: 290, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" }
        );
      }
      return;
    }
  }

  if (m?.animate) {
    m.animate(targetEl, { opacity: [0, targetOpacity], scale: [0.95, 1], y: [10, 0] }, springCfg);
  }
}

async function runFlipOut(targetEl, duration = 0.21) {
  if (!targetEl) return;
  const sourceEl = targetEl._morphSource;
  if (prefersReducedMotion()) return;
  const m = await loadMotion();

  if (
    sourceEl &&
    typeof sourceEl.getBoundingClientRect === "function" &&
    document.body.contains(sourceEl)
  ) {
    const srcRect = sourceEl.getBoundingClientRect();
    const dstRect = targetEl.getBoundingClientRect();
    if (srcRect.width > 0 && dstRect.width > 0) {
      const dx = srcRect.left + srcRect.width / 2 - (dstRect.left + dstRect.width / 2);
      const dy = srcRect.top + srcRect.height / 2 - (dstRect.top + dstRect.height / 2);
      const sx = Math.max(0.12, Math.min(1, srcRect.width / dstRect.width));
      const sy = Math.max(0.12, Math.min(1, srcRect.height / dstRect.height));
      const srcRadius = getNumericRadius(sourceEl);
      const dstRadius = getNumericRadius(targetEl);

      if (m?.animate) {
        await m.animate(
          targetEl,
          {
            x: [0, dx],
            y: [0, dy],
            scaleX: [1, sx],
            scaleY: [1, sy],
            borderRadius: [`${dstRadius}px`, `${srcRadius}px`],
            opacity: [1, 0],
          },
          { duration, ease: MOTION_VARIANTS.easeOutFast }
        ).finished;
        return;
      }
    }
  }

  if (m?.animate) {
    await m.animate(targetEl, { opacity: [1, 0], scale: [1, 0.96] }, { duration: 0.17, ease: "easeIn" }).finished;
  }
}

/**
 * Full Modal FLIP Morph Open (locks background interaction via inert + scroll lock)
 */
export async function morphOpen(sourceEl, targetEl, backdropEl = null, springCfg = SPRING_CONFIGS.morph) {
  if (!targetEl) return;
  targetEl._morphClosing = false;
  targetEl._morphSource = sourceEl || null;
  targetEl._morphBackdrop = backdropEl || null;

  if (backdropEl) {
    backdropEl.hidden = false;
    setBackgroundInert(true);
  }
  targetEl.hidden = false;

  const m = prefersReducedMotion() ? null : await loadMotion();
  if (backdropEl && m?.animate) {
    m.animate(backdropEl, MOTION_VARIANTS.modalBackdropOpen, { duration: 0.22, ease: "easeOut" });
  }

  await runFlipIn(sourceEl, targetEl, springCfg);

  const kids = Array.from(targetEl.querySelectorAll("[data-morph-child]"));
  if (kids.length && m?.animate && m?.stagger && !prefersReducedMotion()) {
    m.animate(
      kids,
      MOTION_VARIANTS.staggerChild,
      { duration: 0.24, delay: m.stagger(0.032, { startDelay: 0.07 }), ease: MOTION_VARIANTS.easeApple }
    );
  }
}

/**
 * Reverse Modal FLIP Morph Close
 */
export async function morphClose(targetEl, backdropEl = null) {
  if (!targetEl || targetEl.hidden || targetEl._morphClosing) return;
  targetEl._morphClosing = true;
  const bd = backdropEl || targetEl._morphBackdrop;
  const sourceEl = targetEl._morphSource;

  const m = prefersReducedMotion() ? null : await loadMotion();
  if (bd && m?.animate) {
    m.animate(bd, MOTION_VARIANTS.modalBackdropClose, { duration: 0.18, ease: "easeIn" });
  }

  await runFlipOut(targetEl, MOTION_VARIANTS.durations.modalClose);

  targetEl.hidden = true;
  targetEl._morphClosing = false;
  targetEl.style.transform = "";
  targetEl.style.opacity = "";
  targetEl.style.borderRadius = "";
  targetEl.style.willChange = "";
  if (bd) {
    bd.hidden = true;
    bd.style.opacity = "";
    setBackgroundInert(false);
  }
  if (sourceEl && typeof sourceEl.focus === "function" && document.body.contains(sourceEl)) {
    sourceEl.focus();
  }
}

/**
 * Body-mounted Floating Popover Morph (Profile menu, Notifications) with localized blur scrim
 */
export async function morphPopover(triggerEl, popoverEl, scrimEl, show, align = "right") {
  if (!popoverEl) return;
  if (show) {
    popoverEl._morphClosing = false;
    popoverEl._morphSource = triggerEl || null;
    if (scrimEl) scrimEl.hidden = false;
    popoverEl.hidden = false;
    positionPopoverFromTrigger(triggerEl, popoverEl, align);

    const m = prefersReducedMotion() ? null : await loadMotion();
    if (scrimEl && m?.animate) {
      m.animate(scrimEl, MOTION_VARIANTS.scrimOpen, { duration: 0.2, ease: "easeOut" });
    }
    await runFlipIn(triggerEl, popoverEl, SPRING_CONFIGS.popover);
    const kids = Array.from(popoverEl.querySelectorAll("[data-morph-child]"));
    if (kids.length && m?.animate && m?.stagger && !prefersReducedMotion()) {
      m.animate(kids, MOTION_VARIANTS.staggerChild, {
        duration: 0.2,
        delay: m.stagger(0.025, { startDelay: 0.05 }),
        ease: MOTION_VARIANTS.easeApple,
      });
    }
    return;
  }

  if (popoverEl.hidden || popoverEl._morphClosing) return;
  popoverEl._morphClosing = true;
  const m = prefersReducedMotion() ? null : await loadMotion();
  if (scrimEl && m?.animate) {
    m.animate(scrimEl, MOTION_VARIANTS.scrimClose, { duration: 0.16, ease: "easeIn" });
  }
  await runFlipOut(popoverEl, MOTION_VARIANTS.durations.popoverClose);
  popoverEl.hidden = true;
  popoverEl._morphClosing = false;
  popoverEl.style.transform = "";
  popoverEl.style.opacity = "";
  popoverEl.style.borderRadius = "";
  if (scrimEl) {
    scrimEl.hidden = true;
    scrimEl.style.opacity = "";
  }
}

export async function animatePageEnter(el) {
  if (!el || prefersReducedMotion()) return;
  const m = await loadMotion();
  if (m?.animate) {
    m.animate(el, MOTION_VARIANTS.pageEnter, {
      duration: MOTION_VARIANTS.durations.page,
      ease: MOTION_VARIANTS.easeApple,
    });
  }
}

/**
 * Smooth coordinated navigation across pages
 */
export async function morphNavigate(url, sourceNavEl = null) {
  if (!url) return;
  if (sourceNavEl && sourceNavEl.classList?.contains("nav-pill")) {
    const parentNav = sourceNavEl.closest("nav");
    parentNav?.querySelectorAll(".nav-pill").forEach((p) => p.classList.remove("is-active"));
    sourceNavEl.classList.add("is-active");
  }
  const pageEl = document.querySelector("[data-motion-page]");
  // If cross-document View Transitions are supported natively, let them animate directly without double-fade
  const supportsCrossDocVT =
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("view-transition-name", "main-nav");
  if (!supportsCrossDocVT && pageEl && !prefersReducedMotion()) {
    const m = await loadMotion();
    if (m?.animate) {
      await m.animate(pageEl, MOTION_VARIANTS.pageExit, { duration: 0.16, ease: "easeIn" }).finished;
    }
  }
  window.location.href = url;
}

export async function animateStagger(selectorOrNodes, opts = {}) {
  const nodes =
    typeof selectorOrNodes === "string"
      ? Array.from(document.querySelectorAll(selectorOrNodes))
      : Array.from(selectorOrNodes || []);
  if (!nodes.length || prefersReducedMotion()) return;

  const m = await loadMotion();
  if (m?.animate && m?.stagger) {
    m.animate(
      nodes,
      { opacity: [0, 1], y: [opts.y ?? 8, 0] },
      {
        duration: opts.duration ?? 0.26,
        delay: m.stagger(opts.step ?? 0.03),
        ease: MOTION_VARIANTS.easeApple,
      }
    );
  }
}

export async function animateNumber(el, targetValue, suffix = "", duration = 0.45) {
  if (!el) return;
  const num = Number(targetValue);
  if (Number.isNaN(num) || prefersReducedMotion()) {
    el.textContent = `${targetValue}${suffix}`;
    return;
  }
  const m = await loadMotion();
  const isFloat = !Number.isInteger(num);
  if (m?.animate) {
    m.animate(0, num, {
      duration,
      ease: MOTION_VARIANTS.easeApple,
      onUpdate: (latest) => {
        el.textContent = isFloat ? `${latest.toFixed(1)}${suffix}` : `${Math.round(latest)}${suffix}`;
      },
    });
  } else {
    el.textContent = `${targetValue}${suffix}`;
  }
}

export async function animateChartLine(polylineEl) {
  if (!polylineEl || prefersReducedMotion()) return;
  try {
    const length = polylineEl.getTotalLength();
    if (!length) return;
    polylineEl.style.strokeDasharray = `${length}`;
    polylineEl.style.strokeDashoffset = `${length}`;
    const m = await loadMotion();
    if (m?.animate) {
      m.animate(polylineEl, { strokeDashoffset: [length, 0] }, { duration: MOTION_VARIANTS.durations.chart, ease: MOTION_VARIANTS.easeApple });
    } else {
      polylineEl.style.strokeDashoffset = "0";
    }
  } catch (_) {}
}

export async function animateHighlight(el) {
  if (!el || prefersReducedMotion()) return;
  const m = await loadMotion();
  if (m?.animate) {
    m.animate(
      el,
      { borderColor: ["rgba(117, 223, 242, 0.72)", "rgba(255, 255, 255, 0.105)"] },
      { duration: 0.9, ease: "easeOut" }
    );
  }
}

window.ResolveMotion = {
  SPRING_CONFIGS,
  MOTION_VARIANTS,
  SHARED_IDS,
  morphOpen,
  morphClose,
  morphPopover,
  morphNavigate,
  positionPopoverFromTrigger,
  animatePageEnter,
  animateStagger,
  animateNumber,
  animateChartLine,
  animateHighlight,
};
