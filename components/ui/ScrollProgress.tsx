"use client";

import { useEffect, useState } from "react";

export default function ScrollProgress() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    // The scroll-to-chat runway (an empty strip of document after the page, see
    // PageWarp) is scrollable but is not page content. Counting it would strand
    // this bar around 60% at the true end of the article, so it comes off both
    // the travelled distance and the total.
    let runwayHeight = 0;
    const measureRunway = () => {
      runwayHeight =
        document.querySelector<HTMLElement>("[data-warp-runway]")
          ?.offsetHeight ?? 0;
    };

    const handleScroll = () => {
      const readableHeight =
        document.documentElement.scrollHeight -
        window.innerHeight -
        runwayHeight;
      const scrollPercent =
        readableHeight > 0
          ? Math.min(100, (window.scrollY / readableHeight) * 100)
          : 0;
      setProgress(scrollPercent);
    };

    measureRunway();
    handleScroll();

    const onResize = () => {
      measureRunway();
      handleScroll();
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <div
      data-warp-ignore
      className="scroll-progress"
      style={{ width: `${progress}%` }}
    />
  );
}
