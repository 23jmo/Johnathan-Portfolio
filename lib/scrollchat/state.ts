import type { PageContext } from "@/types";

/** Phases of the scroll-to-chat experience. */
export type ScrollChatPhase = "idle" | "warping" | "chat" | "reversing";

/**
 * Height of the SCROLL RUNWAY — the strip of extra scrollable document appended
 * after the page content — as a multiple of the viewport height.
 *
 * The runway is the whole mechanism. The page is pinned (sticky) for its entire
 * length, so scrolling through it moves the scrollbar without moving the page,
 * and that travel is what closes the porthole. There is no gesture to detect,
 * no budget to accumulate and no momentum to classify: the browser scrolls, we
 * read where it got to.
 *
 * This single number sets the whole feel. Longer means the glass takes more
 * deliberate scrolling to close and is harder to trip by accident; shorter
 * means it snaps shut on one flick. A little over one screen is enough that no
 * ordinary "scroll to the footer" flick reaches the end, while still reading as
 * one continuous motion.
 */
export const RUNWAY_VIEWPORTS = 1.15;

/**
 * Progress at which the runway counts as fully travelled and the chat commits.
 *
 * Deliberately a hair under 1. The last pixel of a scroll range is not reliably
 * reachable — fractional device pixel ratios, sub-pixel scroll offsets and
 * browsers that settle one unit short of `scrollHeight - innerHeight` all leave
 * a sliver — so a commit gated on an exact 1.0 can simply never fire.
 */
export const COMMIT_PROGRESS = 0.995;

/**
 * Fraction of the runway at which the chat behind the page has finished
 * dissolving in. Read by `ChatFooter`, which saturates its reveal here so the
 * chat is already fully legible well before the porthole finishes closing.
 */
export const COMMIT_RATIO = 0.55;

/**
 * Distance (px) BEFORE the runway begins at which the warp ARMS.
 *
 * Arming is not a threshold — nothing about the warp changes when it fires. It
 * only decides WHEN the feature is allowed to be expensive: the glass filter
 * and the screen glow pre-promote their GPU layers here, and the AudioContext
 * is built here, so those costs are paid before the first warped frame instead
 * of on it. Sized as a short lead-in, so the promoted layers only exist while
 * the visitor is effectively standing at the footer.
 */
export const ARM_GAP = 240;

/**
 * How far ABOVE the runway the page is parked when the chat closes.
 *
 * Closing leaves the document scrolled to its very end, which is also
 * progress = 1 — so without this the visitor would be returned to the page
 * already inside a fully-closed porthole and one scroll event from re-entering
 * the chat they just left. Stepping back up past the runway start puts them at
 * the footer, flat page, with the runway ahead of them again.
 */
export const CLOSE_SCROLL_BACKOFF = 120;

/**
 * Progress steps at which the dial tick sounds. The runway is a dial, so the
 * ticks are quantized by position rather than by input events — scroll fast or
 * slow and the same twelve detents pass under you.
 */
export const DIAL_TICK_STEPS = 12;

/**
 * Spring used where progress animates on its own rather than tracking the
 * scrollbar (the commit's final push to 1, and the reverse). Snappy with a touch of overshoot — the "slight bounce".
 * The warp transforms clamp progress to [0,1] (useTransform clamps by default),
 * so the overshoot never over-warps.
 */
export const PROGRESS_SPRING = {
  type: "spring" as const,
  stiffness: 320,
  damping: 26,
  restDelta: 0.001,
};

/**
 * On commit, the `fly` beat launches once `progress` crosses this — overlapping
 * the two beats so the circle never visibly stalls between "formed" and "flies".
 */
export const FLY_OVERLAP_TRIGGER = 0.9;

/**
 * On close, `progress` starts unwinding once `fly` falls to this. Do not raise
 * above ~0.35: it's the safety margin that keeps the chat's dissolve (which
 * saturates at progress = COMMIT_RATIO) from fading the chat while the clip
 * circle doesn't yet cover the viewport.
 */
export const CLOSE_OVERLAP_TRIGGER = 0.3;

/** Max progress-velocity (units/s) carried into the commit spring — guards
 * against 10–20 units/s wheel spikes launching the warp like a slingshot. */
export const COMMIT_VELOCITY_MAX = 3;

/** Commit beat 2: the completed circle flying down into the chip slot. */
export const FLY_SPRING = {
  type: "spring" as const,
  stiffness: 260,
  damping: 26,
  restDelta: 0.001,
};

/** Exit springs — near-critically damped (no bounce, correct for an exit) and
 * faster than the entry, so leaving feels lighter than arriving. */
export const CLOSE_FLY_SPRING = {
  type: "spring" as const,
  stiffness: 380,
  damping: 32,
  restDelta: 0.001,
};
export const CLOSE_PROGRESS_SPRING = {
  type: "spring" as const,
  stiffness: 360,
  damping: 30,
  restDelta: 0.001,
};

/** ChatChip arrival: ζ≈0.66 — a single ~7% overshoot settling in ~300ms,
 * synchronized with the page-circle's dissolve (playful, no wobble). */
export const CHIP_ARRIVAL_SPRING = {
  type: "spring" as const,
  stiffness: 420,
  damping: 24,
  mass: 0.8,
};

/**
 * Hard ceiling on how long the exit ("reversing") may run before the provider
 * forces it to finish. The normal exit completes in ~350-550ms; if a spring is
 * interrupted mid-flight (HMR remount, a stray value.set() cancelling the
 * animation, a dropped frame) the phase would otherwise wedge at "reversing" —
 * body locked, gesture dead, warp styles cooked. The watchdog snaps both
 * values to 0 and flips idle, which also triggers the style-clear failsafe.
 */
export const REVERSING_WATCHDOG_MS = 1500;

/**
 * ScreenGlow's "armed" brightness ramp over `progress`: steps up just past the
 * commit threshold ("release now = commit"), holds, then releases toward 1 so
 * the bright layer never permanently washes out the typing flash once in chat.
 */
export const ARMED_GLOW_INPUT = [0.52, 0.62, 0.8, 1];
export const ARMED_GLOW_OUTPUT = [0, 0.5, 0.5, 0];

/**
 * Derive a human-friendly page context (title + path) from a pathname. Used to
 * label the chip that "flies into" the chat representing the page you came from.
 */
export function pageContextFromPath(path: string): PageContext {
  if (path === "/" || path === "") return { title: "Home", path: "/" };

  const segments = path.split("/").filter(Boolean);
  const [section, slug] = segments;

  const sectionLabel =
    section === "notes" ? "Notes" : section === "blog" ? "Blog" : section;

  if (slug) {
    const pretty = slug
      .replace(/[-_]/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return { title: `${capitalize(sectionLabel)} — ${pretty}`, path };
  }

  return { title: capitalize(sectionLabel), path };
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
