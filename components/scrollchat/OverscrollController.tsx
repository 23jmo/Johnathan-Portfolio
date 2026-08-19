"use client";

import { useEffect, useRef } from "react";
import { animate } from "framer-motion";
import { useScrollChat } from "./ScrollChatProvider";
import {
  ARM_ACCENT_RESET_RATIO,
  COMMIT_RATIO,
  GESTURE_INITIAL_RESISTANCE,
  GESTURE_LEAD_IN,
  GESTURE_THRESHOLD,
  PROGRESS_SPRING,
  REARM_COOLDOWN,
} from "@/lib/scrollchat/state";
import { ensureAudio, playArm, playDialTick } from "@/lib/scrollchat/audio";

/** A short pause marks release without making the gesture feel sticky. */
const RELEASE_MS = 85;

/**
 * Converts overscroll at the bottom of the page into the shared transition
 * timeline. The same wheel stream that reaches the footer can continue into
 * chat: its first few pixels are resisted, then the resistance smoothly falls
 * away. There is no momentum-only mode, dwell timer, hard cap, or second pull.
 */
export default function OverscrollController() {
  const { phase, progress, open, reducedMotion } = useScrollChat();

  const budget = useRef(0);
  const lastTouchY = useRef<number | null>(null);
  const cooldownUntil = useRef(0);
  const phaseRef = useRef(phase);
  const pulling = useRef(false);
  const springRef = useRef<ReturnType<typeof animate> | null>(null);
  const releaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTickStep = useRef(-1);
  const armAccentFired = useRef(false);
  const touchUsed = useRef(false);

  const vibrate = (pattern: number | number[]) => {
    if (touchUsed.current) navigator.vibrate?.(pattern);
  };

  useEffect(() => {
    phaseRef.current = phase;
    if (phase !== "idle") {
      budget.current = 0;
      pulling.current = false;
      lastTickStep.current = -1;
      armAccentFired.current = false;
      springRef.current?.stop();
      springRef.current = null;
    } else {
      cooldownUntil.current = performance.now() + REARM_COOLDOWN;
    }
  }, [phase]);

  useEffect(() => {
    const atBottom = () =>
      document.documentElement.scrollHeight -
        (window.innerHeight + window.scrollY) <=
      2;

    const canStart = () =>
      phaseRef.current === "idle" &&
      performance.now() >= cooldownUntil.current &&
      atBottom();

    const stopSpring = () => {
      springRef.current?.stop();
      springRef.current = null;
    };

    const setFromBudget = () => {
      const ratio = Math.min(1, budget.current / GESTURE_THRESHOLD);
      progress.set(ratio);

      if (!reducedMotion && ratio > 0) {
        const step = Math.floor(ratio * 10);
        if (step !== lastTickStep.current) {
          lastTickStep.current = step;
          playDialTick(ratio);
          vibrate(5);
        }
        if (!armAccentFired.current && ratio >= COMMIT_RATIO) {
          armAccentFired.current = true;
          playArm();
          vibrate(18);
        } else if (armAccentFired.current && ratio < ARM_ACCENT_RESET_RATIO) {
          armAccentFired.current = false;
        }
      }
      return ratio;
    };

    const beginPull = () => {
      if (!pulling.current) {
        // Preserve the current visual position if a reset spring is interrupted.
        budget.current = progress.get() * GESTURE_THRESHOLD;
      }
      stopSpring();
      pulling.current = true;
    };

    const endPull = () => {
      if (!pulling.current) return;
      pulling.current = false;
      const ratio = Math.min(1, budget.current / GESTURE_THRESHOLD);
      lastTickStep.current = -1;
      armAccentFired.current = false;

      if (ratio >= COMMIT_RATIO) {
        budget.current = 0;
        if (!reducedMotion) vibrate([12, 8, 20]);
        open();
        return;
      }

      if (reducedMotion) {
        budget.current = 0;
        progress.set(0);
        return;
      }

      springRef.current = animate(progress, 0, {
        ...PROGRESS_SPRING,
        onComplete: () => {
          budget.current = 0;
          springRef.current = null;
        },
      });
    };

    const scheduleRelease = () => {
      if (releaseTimer.current) clearTimeout(releaseTimer.current);
      releaseTimer.current = setTimeout(endPull, RELEASE_MS);
    };

    const applyDelta = (delta: number) => {
      if (delta >= 0) {
        const leadIn = Math.min(1, budget.current / GESTURE_LEAD_IN);
        const resistance =
          GESTURE_INITIAL_RESISTANCE +
          (1 - GESTURE_INITIAL_RESISTANCE) * leadIn;
        budget.current += delta * resistance;
      } else {
        // Reversing should feel direct, not rubber-banded.
        budget.current += delta;
      }

      budget.current = Math.min(
        GESTURE_THRESHOLD * 1.05,
        Math.max(0, budget.current)
      );
      const ratio = setFromBudget();

      if (ratio >= 1) {
        if (releaseTimer.current) clearTimeout(releaseTimer.current);
        endPull();
      } else {
        scheduleRelease();
      }
    };

    const onWheel = (event: WheelEvent) => {
      if (event.deltaY <= 0) {
        if (!pulling.current) return;
        event.preventDefault();
        beginPull();
        applyDelta(event.deltaY);
        return;
      }

      if (!pulling.current && !canStart()) return;
      event.preventDefault();
      ensureAudio();
      beginPull();
      applyDelta(event.deltaY);
    };

    const onTouchStart = (event: TouchEvent) => {
      touchUsed.current = true;
      lastTouchY.current = event.touches[0]?.clientY ?? null;
    };

    const onTouchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY ?? null;
      if (y === null || lastTouchY.current === null) return;
      const delta = lastTouchY.current - y;
      lastTouchY.current = y;

      if (delta > 0) {
        if (!pulling.current && !canStart()) return;
        event.preventDefault();
        ensureAudio();
        beginPull();
        applyDelta(delta * 2.1);
      } else if (pulling.current) {
        event.preventDefault();
        beginPull();
        applyDelta(delta * 2.1);
      }
    };

    const onTouchEnd = () => {
      lastTouchY.current = null;
      if (!pulling.current) return;
      if (releaseTimer.current) clearTimeout(releaseTimer.current);
      endPull();
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      if (releaseTimer.current) clearTimeout(releaseTimer.current);
      stopSpring();
    };
  }, [open, progress, reducedMotion]);

  return null;
}
