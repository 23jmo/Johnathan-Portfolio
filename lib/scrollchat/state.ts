import type { PageContext } from "@/types";

/** Phases of the scroll-to-chat experience. */
export type ScrollChatPhase = "idle" | "warping" | "chat" | "reversing";

/** Wheel/touch distance needed to fully traverse the transition. */
export const GESTURE_THRESHOLD = 420;

/**
 * Resistance applied only to the first part of an overscroll. It absorbs a
 * casual trackpad tail without introducing a hard cap or requiring a second
 * gesture; continuing the same scroll smoothly ramps to full strength.
 */
export const GESTURE_LEAD_IN = 110;
export const GESTURE_INITIAL_RESISTANCE = 0.42;

/** Fraction of the gesture at which releasing commits into the chat. */
export const COMMIT_RATIO = 0.52;

/** Cooldown after closing before the overscroll gesture can re-arm, in ms. */
export const REARM_COOLDOWN = 350;

/**
 * Spring used for release snap-back and commit. PageWarp clamps progress to
 * [0,1], so spring overshoot cannot overdrive the transition.
 */
export const PROGRESS_SPRING = {
  type: "spring" as const,
  stiffness: 410,
  damping: 36,
  restDelta: 0.001,
};

/** Max progress-velocity (units/s) carried into the commit spring — guards
 * against 10–20 units/s wheel spikes launching the warp like a slingshot. */
export const COMMIT_VELOCITY_MAX = 3;

/** Exit spring — quick and near-critically damped so leaving feels lighter. */
export const CLOSE_PROGRESS_SPRING = {
  type: "spring" as const,
  stiffness: 460,
  damping: 42,
  restDelta: 0.001,
};

/** ChatChip arrival: a small overshoot synchronized with the orb crossfade. */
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
 * body locked and gesture dead. The watchdog snaps progress to 0 and flips
 * idle, which also triggers the style-clear failsafe.
 */
export const REVERSING_WATCHDOG_MS = 1000;

/**
 * The one-shot "armed" accent fires when the pull crosses COMMIT_RATIO upward
 * and re-arms only after dropping back below this — hysteresis so wobbling
 * around the threshold doesn't chatter the haptic/audio cue.
 */
export const ARM_ACCENT_RESET_RATIO = 0.44;

/**
 * ScreenGlow's "armed" brightness ramp over `progress`: steps up just past the
 * commit threshold ("release now = commit"), holds, then releases toward 1 so
 * the bright layer never permanently washes out the typing flash once in chat.
 */
export const ARMED_GLOW_INPUT = [0.48, 0.58, 0.76, 1];
export const ARMED_GLOW_OUTPUT = [0, 0.42, 0.32, 0];

/**
 * Derive a human-friendly page context (title + path) from a pathname. Used to
 * label the chip representing the page you came from.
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
