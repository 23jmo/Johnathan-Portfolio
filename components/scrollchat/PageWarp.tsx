"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useScrollChat } from "./ScrollChatProvider";
import ChatFooter from "./ChatFooter";
import { CHIP_CENTER_FROM_BOTTOM, CHIP_DIAMETER } from "@/lib/scrollchat/chip";

const LENS_DIAMETER = 152;
const LENS_RADIUS = LENS_DIAMETER / 2;
const MAX_LIFT_FRACTION = 0.12;
const BLOB_POINT_COUNT = 48;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const smoothstep = (value: number) => {
  const x = clamp01(value);
  return x * x * (3 - 2 * x);
};

function liquidClipPath(
  centerX: number,
  centerY: number,
  radius: number,
  collapse: number,
  flight: number,
  velocity: number
) {
  // A low-frequency, deterministic silhouette deformation makes the live page
  // gather like a membrane instead of being punched out by a perfect circle.
  // It peaks during formation, then relaxes into the finished glass sphere.
  const formationEnergy = Math.sin(Math.PI * collapse);
  const velocityEnergy = Math.min(1, Math.abs(velocity) * 0.55);
  const amplitude =
    radius *
    (0.028 * formationEnergy + 0.018 * velocityEnergy * collapse) *
    (1 - flight);
  const phase = collapse * Math.PI * 1.35;
  const points: string[] = [];

  for (let index = 0; index < BLOB_POINT_COUNT; index += 1) {
    const angle = (index / BLOB_POINT_COUNT) * Math.PI * 2;
    const ripple =
      Math.sin(angle * 3 + phase) * 0.58 +
      Math.sin(angle * 5 - phase * 0.72) * 0.29 +
      Math.cos(angle * 2 + phase * 0.4) * 0.13;
    const pointRadius = radius + amplitude * ripple;
    const x = centerX + Math.cos(angle) * pointRadius;
    const y = centerY + Math.sin(angle) * pointRadius;
    points.push(`${x.toFixed(2)}px ${y.toFixed(2)}px`);
  }

  return `polygon(${points.join(",")})`;
}

interface LandingTarget {
  x: number;
  y: number;
  diameter: number;
}

/**
 * Morphs the actual live page into a liquid-glass lens and lands that same page
 * in the chat input. The page is never replaced by a proxy illustration:
 *
 * 1. The live page lifts and collapses through a circular clip.
 * 2. Its pixels magnify inside the forming lens and squash/stretch with gesture
 *    velocity, producing a liquid deformation without an SVG filter graph.
 * 3. The clipped page and a localized glass rim fly together into ChatChip.
 *
 * The removed SVG displacement filter processed the entire viewport several
 * times per frame. This version builds the lens from the live page transform,
 * an organic clip, and a localized glass rim without resampling the viewport.
 */
export default function PageWarp({ children }: { children: ReactNode }) {
  const { progress, phase, reducedMotion } = useScrollChat();
  const pageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const clearStylesRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (reducedMotion) return;

    let viewportWidth = window.innerWidth;
    let viewportHeight = window.innerHeight;
    let centerX = viewportWidth / 2;
    let centerYDocument = window.scrollY + viewportHeight / 2;
    let maximumRadius = Math.hypot(viewportWidth, viewportHeight) * 0.62;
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
      centerX = viewportWidth / 2;
      centerYDocument = window.scrollY + viewportHeight / 2;
      maximumRadius = Math.hypot(viewportWidth, viewportHeight) * 0.62;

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
      const content = contentRef.current;
      const lens = lensRef.current;

      if (page) {
        page.style.clipPath = "";
        page.style.transform = "";
        page.style.transformOrigin = "";
        page.style.opacity = "";
        page.style.position = "";
        page.style.zIndex = "";
        page.style.pointerEvents = "";
        page.style.willChange = "";
        page.style.background = "";
      }
      if (content) {
        content.style.transform = "";
        content.style.transformOrigin = "";
        content.style.willChange = "";
      }
      if (lens) {
        lens.style.display = "none";
        lens.style.transform = "";
        lens.style.opacity = "";
        lens.style.willChange = "";
      }
      applied = false;
    };

    const apply = (rawProgress: number) => {
      const page = pageRef.current;
      const content = contentRef.current;
      const lens = lensRef.current;
      if (!page || !content || !lens) return;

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
        page.style.transformOrigin = `${centerX}px ${centerYDocument}px`;
        page.style.willChange = "transform, clip-path, opacity";
        page.style.background = "var(--background)";
        content.style.transformOrigin = `${centerX}px ${centerYDocument}px`;
        content.style.willChange = "transform";
        lens.style.willChange = "transform, opacity";
        applied = true;
      }

      // The live page becomes a complete 152px lens before it reaches the chip.
      const collapse = smoothstep((value - 0.03) / 0.64);
      const circleForm = Math.sqrt(collapse);
      const radius =
        maximumRadius + (LENS_RADIUS - maximumRadius) * circleForm;
      // Pull the page upward like elastic material, then return its center as the
      // sphere completes so the flight begins from a stable visual anchor.
      const pull = smoothstep(value / 0.5);
      const lift =
        viewportHeight * MAX_LIFT_FRACTION * pull * (1 - collapse);

      // Flight overlaps the end of the collapse: there is never a resting frame
      // between "finished lens" and "moving toward the chip".
      const flight = smoothstep((value - 0.54) / 0.42);
      const landingScale = target.diameter / LENS_DIAMETER;
      const baseScale = 1 + (landingScale - 1) * flight;
      const translateX = (target.x - centerX) * flight;
      const translateY =
        -lift + (target.y - viewportHeight / 2 + lift) * flight;

      // Velocity deforms both the clipped page and its glass rim. The opposite
      // X/Y scales keep the lens volume visually stable while it feels liquid.
      const velocity = progress.getVelocity();
      page.style.clipPath = liquidClipPath(
        centerX,
        centerYDocument,
        radius,
        collapse,
        flight,
        velocity
      );
      let wobble =
        Math.max(-0.055, Math.min(0.055, -velocity * 0.014)) *
        collapse *
        (1 - flight);
      if (Math.abs(wobble) < 0.0015) wobble = 0;
      const scaleX = baseScale * (1 - wobble);
      const scaleY = baseScale * (1 + wobble);
      const sharedTransform = `translate3d(${translateX}px, ${translateY}px, 0) scale(${scaleX}, ${scaleY})`;
      page.style.transform = sharedTransform;

      // Mild, center-origin magnification makes the page pixels read through a
      // curved lens. It fades slightly during flight so the chip handoff stays
      // crisp and never requires filtering the full page.
      const magnification = 1 + collapse * (1 - flight * 0.55) * 0.072;
      const contentDriftX = Math.sin(collapse * Math.PI) * radius * 0.012;
      const contentDriftY = -Math.sin(collapse * Math.PI * 0.82) * radius * 0.009;
      content.style.transform = `translate3d(${contentDriftX}px, ${contentDriftY}px, 0) scale(${magnification})`;

      // The real page stays visible until it reaches the input, then crossfades
      // directly onto ChatChip over the final few frames.
      const handoff = smoothstep((value - 0.84) / 0.13);
      const pageOpacity = 1 - handoff;
      page.style.opacity = String(pageOpacity);

      // Glass material appears only once the lens is localized. Avoiding a
      // full-viewport glass layer is the key performance boundary.
      const glassReveal = smoothstep((collapse - 0.42) / 0.4);
      if (glassReveal > 0.001 && pageOpacity > 0.001) {
        const lensScale = (radius * 2) / LENS_DIAMETER;
        lens.style.display = "block";
        lens.style.transform = `translate3d(${translateX}px, ${translateY}px, 0) scale(${lensScale * scaleX}, ${lensScale * scaleY})`;
        lens.style.opacity = String(glassReveal * pageOpacity);
      } else {
        lens.style.display = "none";
      }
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
          <div ref={contentRef} data-warp-content>
            {children}
          </div>
        </div>
      </div>

      <div
        ref={lensRef}
        data-warp-lens
        aria-hidden
        className="scrollchat-live-lens pointer-events-none fixed left-1/2 top-1/2 z-[9997] hidden"
        style={{
          width: LENS_DIAMETER,
          height: LENS_DIAMETER,
          marginLeft: -LENS_RADIUS,
          marginTop: -LENS_RADIUS,
        }}
      >
        <div className="scrollchat-live-lens__refraction absolute -inset-[3%] rounded-full" />
        <div className="scrollchat-live-lens__rim absolute inset-0 rounded-full" />
        <div className="scrollchat-live-lens__caustic absolute inset-0 rounded-full" />
        <div className="scrollchat-live-lens__glint absolute inset-0 rounded-full" />
      </div>
    </>
  );
}
