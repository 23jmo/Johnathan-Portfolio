"use client";

import { useEffect, useRef } from "react";
import { useScrollChat } from "./ScrollChatProvider";
import {
  ARM_GAP,
  CLOSE_SCROLL_BACKOFF,
  COMMIT_PROGRESS,
  DIAL_TICK_STEPS,
} from "@/lib/scrollchat/state";
import { ensureAudio, playDialTick } from "@/lib/scrollchat/audio";

/**
 * Drives the warp from the page's OWN scrollbar. Renders nothing.
 *
 * `PageWarp` appends a RUNWAY — a strip of empty, scrollable document after the
 * page content — and pins the content across it with `position: sticky`. So the
 * last stretch of the page scrolls without the page moving, and this component
 * turns the scrollbar's travel through that stretch straight into `progress`:
 *
 *     progress = (scrollY - runwayStart) / runwayHeight,  clamped 0..1
 *
 * Everything the old overscroll gesture had to reconstruct is now simply not a
 * problem, because the browser is doing the scrolling:
 *
 *  - No `preventDefault`, so no non-passive `wheel` listener, so the whole
 *    document keeps Chrome's passive-scroll fast path on every page.
 *  - No momentum classification. Trackpad inertia, a flick on a phone, a drag
 *    of the scrollbar, Page Down, or the keyboard's End key all move the
 *    scrollbar, and the warp follows the scrollbar. There is nothing left for
 *    an inertia tail to "trip".
 *  - No commit ratio and no release detection. The threshold IS the end of the
 *    runway: travel it and you are in the chat.
 *
 * The one thing scroll position cannot express is the exit, because closing the
 * chat leaves the document parked at its very end — which is also progress = 1.
 * See the phase effect below.
 */
export default function ScrollRunway() {
  const { phase, progress, open, reducedMotion, armed } = useScrollChat();

  /** Document scroll offset at which the runway begins (the pin point). */
  const runwayStart = useRef(0);
  /** Length of the runway in px; 0 means "no runway mounted" (reduced motion). */
  const runwayHeight = useRef(0);
  const phaseRef = useRef(phase);
  /**
   * Blocks the scroll binding across the whole chat session AND the frames
   * either side of it. Without it, unlocking the body on close dispatches a
   * scroll event while the document is still parked at the runway's end, and
   * the handler would read progress = 1 and re-commit instantly.
   */
  const bindingSuspended = useRef(false);
  /**
   * True only when THIS session was entered by travelling the runway. The "Ask
   * my AI" button can open the chat from anywhere in the document, and yanking
   * the visitor to the footer when they close it would be a non-sequitur.
   */
  const enteredViaRunway = useRef(false);
  /**
   * Commits are EDGE-triggered: the runway has to be left and re-entered before
   * it can fire again. Level-triggering ("progress is 1, so open") looks
   * equivalent and is not — the document sits parked at the runway's end for
   * the whole chat session, so every path that resumes the binding resumes it
   * standing on the trigger, and any one of them that reads scroll a frame
   * before the exit scroll lands re-opens the chat the visitor just closed.
   */
  const commitArmed = useRef(true);
  /** Last dial detent sounded, so a tick fires on crossing rather than on move. */
  const lastTickStep = useRef(-1);
  /**
   * navigator.vibrate is only permitted after a real tap, and warns loudly on
   * trackpad input, so haptics stay off until a touch has actually happened.
   */
  const touchUsed = useRef(false);

  useEffect(() => {
    if (reducedMotion) return;

    const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

    /**
     * Cache the runway's position. Measured from the live spacer element rather
     * than recomputed from `RUNWAY_VIEWPORTS`, so the number here can never
     * drift from the number CSS actually laid out.
     */
    const measure = () => {
      const runwayElement =
        document.querySelector<HTMLElement>("[data-warp-runway]");
      if (!runwayElement) {
        runwayHeight.current = 0;
        return;
      }
      const height = runwayElement.offsetHeight;
      const maxScroll =
        document.documentElement.scrollHeight - window.innerHeight;
      runwayHeight.current = height;
      runwayStart.current = Math.max(0, maxScroll - height);
    };

    const setArmed = (value: number) => {
      if (armed.get() !== value) armed.set(value);
    };

    const syncFromScroll = () => {
      if (bindingSuspended.current || phaseRef.current !== "idle") return;
      const height = runwayHeight.current;
      if (height <= 0) return;

      const travelled = window.scrollY - runwayStart.current;

      // ARM before the runway, not on it: the glass filter and the screen glow
      // promote their GPU layers off the back of this, and the point is to have
      // paid for that by the time the first warped frame is drawn.
      if (travelled >= -ARM_GAP) {
        setArmed(1);
        ensureAudio();
      } else {
        setArmed(0);
      }

      const ratio = clamp01(travelled / height);
      progress.set(ratio);

      // The runway is a dial. Ticks are quantized by POSITION, so scrolling
      // fast or slow passes the same twelve detents instead of chattering at
      // whatever rate the input device happens to emit events.
      const step = Math.floor(ratio * DIAL_TICK_STEPS);
      if (ratio > 0 && step !== lastTickStep.current) {
        lastTickStep.current = step;
        playDialTick(ratio);
        if (touchUsed.current) navigator.vibrate?.(4);
      } else if (ratio === 0) {
        lastTickStep.current = -1;
      }

      if (ratio < COMMIT_PROGRESS) {
        commitArmed.current = true;
      } else if (commitArmed.current) {
        commitArmed.current = false;
        enteredViaRunway.current = true;
        bindingSuspended.current = true;
        if (touchUsed.current) navigator.vibrate?.([12, 8, 20]);
        open();
      }
    };

    const onScroll = () => syncFromScroll();
    const onResize = () => {
      measure();
      syncFromScroll();
    };
    const onTouchStart = () => {
      touchUsed.current = true;
    };

    measure();
    syncFromScroll();

    // Content height moves for reasons no scroll or resize event reports —
    // fonts landing, images decoding, the Spotify widget appearing — and every
    // one of them shifts where the runway starts.
    const wrapper = document.querySelector<HTMLElement>("[data-warp-wrapper]");
    const resizeObserver = wrapper ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(wrapper!);

    // Every listener here is passive. That is the point of the rewrite.
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("touchstart", onTouchStart);
      armed.set(0);
    };
  }, [armed, open, progress, reducedMotion]);

  /**
   * Hand `progress` to the provider for the whole chat session, and take it
   * back on the way out.
   *
   * The exit needs the extra care. Closing leaves the document scrolled to its
   * very last pixel, which is the runway's end, which is progress = 1 — so
   * simply resuming the binding would drop the visitor back onto the page
   * inside an already-closed porthole and re-commit on the next scroll event.
   * Park them above the runway first, with the binding still suspended, and
   * only then let scroll drive again.
   */
  useEffect(() => {
    phaseRef.current = phase;

    if (phase !== "idle") {
      bindingSuspended.current = true;
      return;
    }
    if (!bindingSuspended.current) return;

    // The provider drops `body.scrollchat-locked` in its own effect during this
    // same commit; the document is not scrollable until that style lands, so
    // the restore waits a frame, and the resume waits for the scroll event the
    // restore itself dispatches.
    let resumeFrame = 0;
    const restoreFrame = requestAnimationFrame(() => {
      if (enteredViaRunway.current) {
        enteredViaRunway.current = false;
        // "instant", NOT "auto": `auto` defers to CSS, and this site sets
        // `scroll-behavior: smooth` on the root. A smooth exit scroll takes
        // hundreds of ms to leave the runway, during which the binding resumes
        // with the document still parked on the commit line — which used to
        // re-open the chat mid-close, every time.
        window.scrollTo({
          top: Math.max(0, runwayStart.current - CLOSE_SCROLL_BACKOFF),
          behavior: "instant",
        });
      }
      lastTickStep.current = -1;
      resumeFrame = requestAnimationFrame(() => {
        bindingSuspended.current = false;
        // Re-sync in case the chat was opened from the button mid-runway, where
        // scroll position and `progress` have quietly disagreed all session.
        window.dispatchEvent(new Event("scroll"));
      });
    });

    return () => {
      cancelAnimationFrame(restoreFrame);
      cancelAnimationFrame(resumeFrame);
    };
  }, [phase]);

  return null;
}
