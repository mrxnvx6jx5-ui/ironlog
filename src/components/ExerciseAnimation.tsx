"use client";

import { useEffect, useRef, useState } from "react";
import { usePrefersReducedMotion } from "@/lib/usePrefersReducedMotion";

/**
 * Exercise overhaul Step 3 Part B (docs/exercise-overhaul.md) — replaces the
 * earlier hand-built kinematic rig (committed as `71a2e41`, now retired; see
 * the "Animation source" section) with a player over licensed art imported
 * by scripts/import-workout-guide-art.ts (Workout Guide, 3 frames/exercise)
 * and scripts/trace-everkinetic.ts (Everkinetic fallback, 2 frames/exercise,
 * folder prefixed `everkinetic-`).
 *
 * Every frame is a static SVG under public/exercise-art/<slug>/frame-N.svg
 * with a single `fill="currentColor"` path (or, for a traced Everkinetic
 * fallback, scripts/trace-everkinetic.ts's output in the same shape) — so
 * recolouring is a plain CSS `color` on this component's own element, no
 * per-frame DOM rewriting.
 *
 * No animation library: frames crossfade via a single CSS opacity
 * transition per frame, swapped on a plain interval. That's the entire
 * "animation" — nothing here needed requestAnimationFrame, much less a
 * tweening library.
 *
 * Lazy-loaded: frames fetch only once this component scrolls into view
 * (IntersectionObserver), so an exercise list renders instantly without
 * pulling in art for rows the athlete hasn't scrolled to. A module-level
 * promise cache means revisiting the same exercise later in the session
 * (e.g. navigating back) doesn't re-fetch it.
 *
 * Colour is deliberately NOT set here — `currentColor` inherits whatever
 * `color` the surrounding element has, the same convention Card.tsx already
 * uses for its `inverse` tone (Ironbark background, `var(--color-text-inverse)`
 * text). That's what makes this component correct on both a normal page and
 * an inverse/dark-treatment section without knowing which one it's in — see
 * the dev preview page, which renders every exercise on both.
 */

export type ExerciseAnimationProps = {
  /** The art folder under public/exercise-art/ — e.g. "squat" (Workout
   *  Guide) or "everkinetic-tate-press" (traced Everkinetic fallback). */
  slug: string;
  /** Rendered width/height in px (frames are square). */
  size?: number;
  /** Crossfade cadence — time each frame holds before the next starts
   *  fading in. Doc's target range is 0.8-1.2s; defaults to the middle. */
  frameDurationMs?: number;
};

const FRAME_COUNT_BY_SOURCE = { "workout-guide": 3, everkinetic: 2 } as const;

function sourceOf(slug: string): keyof typeof FRAME_COUNT_BY_SOURCE {
  return slug.startsWith("everkinetic-") ? "everkinetic" : "workout-guide";
}

/** Every stored frame is a fixed 512x512 document (Part B's "shared box" —
 *  see trace-everkinetic.ts) — rewritten here to scale with its container
 *  instead of rendering at a fixed pixel size. */
function scaleToContainer(svg: string): string {
  return svg.replace('width="512" height="512"', 'width="100%" height="100%"');
}

const frameCache = new Map<string, Promise<string>>();

function fetchFrame(url: string): Promise<string> {
  let cached = frameCache.get(url);
  if (!cached) {
    cached = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.text();
    }).then(scaleToContainer);
    frameCache.set(url, cached);
  }
  return cached;
}

/** True once the element has scrolled into view (or immediately, in an
 *  environment with no IntersectionObserver — SSR-safe, never blocks). */
function useInView(ref: React.RefObject<HTMLDivElement | null>): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !ref.current) {
      setInView(true);
      return;
    }
    const el = ref.current;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" }, // start loading a little before it's actually on screen
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return inView;
}

export function ExerciseAnimation({ slug, size = 120, frameDurationMs = 1000 }: ExerciseAnimationProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inView = useInView(containerRef);
  const reducedMotion = usePrefersReducedMotion();
  const [frames, setFrames] = useState<string[] | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);

  const frameCount = FRAME_COUNT_BY_SOURCE[sourceOf(slug)];

  useEffect(() => {
    if (!inView) return;
    let cancelled = false;
    Promise.all(Array.from({ length: frameCount }, (_, i) => fetchFrame(`/exercise-art/${slug}/frame-${i + 1}.svg`)))
      .then((loaded) => { if (!cancelled) setFrames(loaded); })
      .catch(() => { if (!cancelled) setFrames([]); }); // no art for this slug — render nothing, not a broken placeholder
    return () => { cancelled = true; };
  }, [inView, slug, frameCount]);

  useEffect(() => {
    if (!frames || frames.length < 2 || reducedMotion) return;
    const id = setInterval(() => setFrameIndex((i) => (i + 1) % frames.length), frameDurationMs);
    return () => clearInterval(id);
  }, [frames, reducedMotion, frameDurationMs]);

  if (frames && frames.length === 0) return null;

  return (
    <div ref={containerRef} style={{ width: size, height: size }}>
      {frames && reducedMotion && (
        <div style={{ display: "flex", gap: "4px", width: "100%", height: "100%" }}>
          {frames.map((svg, i) => (
            <div key={i} style={{ flex: 1, height: "100%" }} dangerouslySetInnerHTML={{ __html: svg }} />
          ))}
        </div>
      )}
      {frames && !reducedMotion && (
        <div style={{ position: "relative", width: "100%", height: "100%" }}>
          {frames.map((svg, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                inset: 0,
                opacity: i === frameIndex ? 1 : 0,
                transition: `opacity ${Math.round(frameDurationMs * 0.4)}ms ease-in-out`,
              }}
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
