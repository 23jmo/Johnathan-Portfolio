"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useScrollChat } from "./ScrollChatProvider";
import ChatFooter from "./ChatFooter";
import { CHIP_CENTER_FROM_BOTTOM, CHIP_DIAMETER } from "@/lib/scrollchat/chip";

const ORB_SIZE = 152;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smoothstep = (value: number) => {
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
};

interface LandingTarget {
  x: number;
  y: number;
  diameter: number;
}

/**
 * Lightweight page-to-chat handoff.
 *
 * The previous version filtered the live page through a viewport-sized SVG
 * displacement graph. Attaching that graph could block the first transition
 * frame for hundreds of milliseconds. This version keeps the visual story but
 * separates the jobs:
 *
 * - The live page only translates, scales, and fades.
 * - A fixed 152px glass orb forms at the center and flies to the chat chip.
 * - The stationary chat is revealed underneath throughout the same timeline.
 *
 * Only compositor-friendly page properties change per frame. The glass styling
 * is confined to the small orb instead of re-rasterizing the viewport.
 */
export default function PageWarp({ children }: { children: ReactNode }) {
  const { progress, phase, reducedMotion } = useScrollChat();
  const pageRef = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLDivElement>(null);
  const clearStylesRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (reducedMotion) return;

    let viewportWidth = window.innerWidth;
    let viewportHeight = window.innerHeight;
    let target: LandingTarget = {
      x: viewportWidth / 2,
      y: viewportHeight - CHIP_CENTER_FROM_BOTTOM,
      diameter: CHIP_DIAMETER,
    };
    let applied = false;
    let rafId: number | null = null;

    const measure = () => {
      viewportWidth = window.innerWidth;
      viewportHeight = window.innerHeight;
      const chip = document.querySelector<HTMLElement>("[data-chat-chip]");
      if (!chip) {
        target = {
          x: viewportWidth / 2,
          y: viewportHeight - CHIP_CENTER_FROM_BOTTOM,
          diameter: CHIP_DIAMETER,
        };
        return;
      }

      const rect = chip.getBoundingClientRect();
      target = {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        diameter: rect.width,
      };
    };

    const clearStyles = () => {
      const page = pageRef.current;
      const orb = orbRef.current;
      if (page) {
        page.style.transform = "";
        page.style.transformOrigin = "";
        page.style.opacity = "";
        page.style.position = "";
        page.style.zIndex = "";
        page.style.pointerEvents = "";
        page.style.willChange = "";
        page.style.background = "";
      }
      if (orb) {
        orb.style.display = "none";
        orb.style.transform = "";
        orb.style.opacity = "";
        orb.style.willChange = "";
      }
      applied = false;
    };

    const apply = (rawProgress: number) => {
      const page = pageRef.current;
      const orb = orbRef.current;
      if (!page || !orb) return;

      const value = clamp01(rawProgress);
      if (value <= 0.0008) {
        clearStyles();
        return;
      }

      if (!applied) {
        measure();
        page.style.position = "relative";
        page.style.zIndex = "9996";
        page.style.pointerEvents = "none";
        page.style.transformOrigin = "50% 100%";
        page.style.willChange = "transform, opacity";
        page.style.background = "var(--background)";
        orb.style.display = "block";
        orb.style.willChange = "transform, opacity";
        applied = true;
      }

      // A restrained lift follows the finger. The page then dissolves while the
      // orb carries the spatial continuity into the input.
      const pull = smoothstep(value / 0.52);
      const pageExit = smoothstep((value - 0.12) / 0.62);
      const pageLift = Math.min(30, viewportHeight * 0.035) * pull;
      const pageScale = 1 - pageExit * 0.018;
      page.style.transform = `translate3d(0, ${-pageLift}px, 0) scale(${pageScale})`;
      page.style.opacity = String(1 - pageExit);

      // Form early enough to be visible during the pull, then overlap its flight
      // with the page exit. There is no intermediate resting circle.
      const formation = smoothstep((value - 0.08) / 0.4);
      const flight = smoothstep((value - 0.43) / 0.52);
      const handoff = smoothstep((value - 0.82) / 0.15);
      const formedScale = 0.5 + formation * 0.62;
      const landingScale = target.diameter / ORB_SIZE;
      const orbScale = formedScale + (landingScale - formedScale) * flight;
      const translateX = (target.x - viewportWidth / 2) * flight;
      const translateY = (target.y - viewportHeight / 2) * flight;

      orb.style.transform = `translate3d(${translateX}px, ${translateY}px, 0) scale(${orbScale})`;
      orb.style.opacity = String(formation * (1 - handoff));
    };

    const scheduleApply = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        apply(progress.get());
      });
    };

    const onResize = () => {
      measure();
      scheduleApply();
    };

    measure();
    apply(progress.get());
    const unsubscribe = progress.on("change", scheduleApply);
    window.addEventListener("resize", onResize, { passive: true });
    clearStylesRef.current = clearStyles;

    return () => {
      unsubscribe();
      window.removeEventListener("resize", onResize);
      if (rafId !== null) cancelAnimationFrame(rafId);
      clearStyles();
      clearStylesRef.current = null;
    };
  }, [progress, reducedMotion]);

  // Authoritative cleanup after close, including interrupted/HMR transitions.
  useEffect(() => {
    if (phase === "idle") clearStylesRef.current?.();
  }, [phase]);

  if (reducedMotion) {
    return (
      <>
        {children}
        <ChatFooter />
      </>
    );
  }

  return (
    <>
      <div data-warp-wrapper>
        <ChatFooter />
        <div ref={pageRef} data-warp-page>
          {children}
        </div>
      </div>

      <div
        ref={orbRef}
        data-warp-orb
        aria-hidden
        className="scrollchat-orb pointer-events-none fixed left-1/2 top-1/2 z-[9997] hidden"
        style={{
          width: ORB_SIZE,
          height: ORB_SIZE,
          marginLeft: -ORB_SIZE / 2,
          marginTop: -ORB_SIZE / 2,
        }}
      >
        <div className="scrollchat-orb__rim absolute inset-0 rounded-full" />
        <div className="scrollchat-orb__glint absolute inset-0 rounded-full" />
        <div className="scrollchat-orb__page absolute inset-[22%] rounded-[22%]">
          <span className="absolute left-[18%] right-[18%] top-[22%] h-[8%] rounded-full bg-white/55" />
          <span className="absolute left-[18%] right-[34%] top-[40%] h-[6%] rounded-full bg-white/30" />
          <span className="absolute left-[18%] right-[24%] top-[54%] h-[6%] rounded-full bg-white/20" />
          <span className="absolute bottom-[12%] left-1/2 h-[5%] w-[34%] -translate-x-1/2 rounded-full bg-white/35" />
        </div>
      </div>
    </>
  );
}
