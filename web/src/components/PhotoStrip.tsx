"use client";

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** Pixels a pressed mouse travels before it counts as a drag, not a click on a credit link. */
const DRAG_FROM = 6;

const smooth = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** A sideways row of photos (`<figure>`s). Touch swipes it as before; a mouse gets arrows and can drag it; keys scroll it once focused. */
export function PhotoStrip({ label, children }: { label: string; children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  /** Set when a drag ends, so the click the browser sends right after it doesn't open a link. */
  const justDragged = useRef(false);
  const [more, setMore] = useState({ before: false, after: false });

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const measure = () => {
      const before = el.scrollLeft > 4;
      const after = el.scrollLeft < el.scrollWidth - el.clientWidth - 4;
      setMore((m) => (m.before === before && m.after === after ? m : { before, after }));
    };
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      resized.disconnect();
    };
  }, []);

  /** Scroll by whole photos: one photo is the distance between the first two. */
  const step = (el: HTMLDivElement) => {
    const [a, b] = el.children as unknown as HTMLElement[];
    return b ? b.offsetLeft - a.offsetLeft : el.clientWidth;
  };
  const go = (by: 1 | -1) => {
    const el = strip.current;
    if (el) el.scrollTo({ left: (Math.round(el.scrollLeft / step(el)) + by) * step(el), behavior: smooth() });
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    justDragged.current = false;
    if (e.pointerType === "mouse" && e.button === 0) drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved) {
      // The button was let go outside the strip before the drag began.
      if (e.buttons === 0) { drag.current = null; return; }
      if (Math.abs(dx) < DRAG_FROM) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.dataset.dragging = "";
    }
    e.currentTarget.scrollLeft = d.left - dx;
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.moved) return;
    justDragged.current = true;
    const el = e.currentTarget;
    // Land on the next photo in the drag's direction, then let the CSS snapping take over again.
    const at = el.scrollLeft / step(el);
    const left = (el.scrollLeft > d.left ? Math.ceil(at - 0.15) : Math.floor(at + 0.15)) * step(el);
    const settle = () => { if (!drag.current) delete el.dataset.dragging; };
    el.addEventListener("scrollend", settle, { once: true });
    window.setTimeout(settle, 700);
    el.scrollTo({ left, behavior: smooth() });
  };
  const click = (e: MouseEvent<HTMLDivElement>) => {
    if (!justDragged.current) return;
    justDragged.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const scrolls = more.before || more.after;
  return (
    <div className="strip-wrap">
      <div
        ref={strip}
        className="strip"
        role="group"
        aria-label={label}
        tabIndex={scrolls ? 0 : undefined}
        data-scrolls={scrolls || undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClickCapture={click}
        onDragStart={(e) => e.preventDefault()}
      >
        {children}
      </div>
      {scrolls && (
        <>
          <button type="button" className="strip-arrow strip-prev" aria-label="Previous photo" disabled={!more.before} onClick={() => go(-1)}><ChevronLeft aria-hidden /></button>
          <button type="button" className="strip-arrow strip-next" aria-label="Next photo" disabled={!more.after} onClick={() => go(1)}><ChevronRight aria-hidden /></button>
        </>
      )}
    </div>
  );
}
