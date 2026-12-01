// Layout probe for Layer A QA. Rendered only when the `qa` input prop is set (never in a published render). After the
// frame lays out it measures every visible text leaf and reports it through the browser console, which the QA CLI
// captures with renderStill's onBrowserLog. Pure measurement: it changes nothing on screen.
import { useEffect, useState } from "react";
import { continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";

export type QaBox = { text: string; x: number; y: number; w: number; h: number; fontSize: number; opacity: number; clipped: boolean; caption: boolean };

function effectiveOpacity(element: Element | null): number {
  let value = 1;
  for (let node = element as HTMLElement | null; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return 0;
    value *= Number(style.opacity);
  }
  return value;
}

export const QaProbe: React.FC = () => {
  const frame = useCurrentFrame();
  const [handle] = useState(() => delayRender("capx-qa-probe"));
  const { width: compositionWidth, height: compositionHeight } = useVideoConfig();
  useEffect(() => {
    // Measure after layout settles (two animation frames), then release the render.
    let cancelled = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!cancelled) measure(); }));
    return () => { cancelled = true; };
    function measure() {
    const boxes: QaBox[] = [];
    // Measure relative to the lesson root: Remotion may place the composition anywhere in the page.
    const origin = document.querySelector("[data-qa-origin]");
    const root = origin ? origin.getBoundingClientRect() : { left: 0, top: 0 };
    const far = document.querySelector("[data-qa-far]");
    const farRect = far ? far.getBoundingClientRect() : null;
    const scaleX = farRect && farRect.left > root.left ? (farRect.left - root.left) / compositionWidth : 1;
    const scaleY = farRect && farRect.top > root.top ? (farRect.top - root.top) / compositionHeight : 1;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set<Element>();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = (node.textContent ?? "").trim();
      const element = node.parentElement;
      if (!text || !element || seen.has(element) || element.closest("svg")) continue;
      seen.add(element);
      const opacity = effectiveOpacity(element);
      if (opacity < 0.05) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const style = getComputedStyle(element);
      const clipper = element.closest("[data-qa-clip]") as HTMLElement | null;
      const clipped = element.scrollWidth > element.clientWidth + 2 && style.overflow === "hidden" || Boolean(clipper && clipper.scrollWidth > clipper.clientWidth + 2);
      boxes.push({ text: text.slice(0, 80), x: Math.round((rect.left - root.left) / scaleX), y: Math.round((rect.top - root.top) / scaleY), w: Math.round(rect.width / scaleX), h: Math.round(rect.height / scaleY),
        fontSize: parseFloat(style.fontSize), opacity: Math.round(opacity * 100) / 100, clipped, caption: Boolean(element.closest("[data-qa-caption]")) });
    }
    console.log("CAPX_QA " + JSON.stringify({ frame, width: compositionWidth, height: compositionHeight, scale: [scaleX, scaleY], boxes }));
    continueRender(handle);
    }
  }, [frame, handle, compositionWidth, compositionHeight]);
  return <>
    <div data-qa-origin style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, pointerEvents: "none" }} />
    <div data-qa-far style={{ position: "absolute", left: compositionWidth, top: compositionHeight, width: 1, height: 1, pointerEvents: "none" }} />
  </>;
};
