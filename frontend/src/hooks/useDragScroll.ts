import { useRef, type MouseEvent } from "react";

/**
 * Lets a wide table be moved by holding the mouse down on it and dragging, not only by its scrollbar.
 * A drag of more than a few pixels is not a click, so it won't open the row under the mouse.
 */
export function useDragScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const drag = useRef({ active: false, moved: false, x: 0, y: 0, left: 0, top: 0 });

  const stop = () => {
    drag.current.active = false;
  };

  return {
    ref,
    onMouseDown(event: MouseEvent) {
      const box = ref.current;
      if (event.button !== 0 || !box) return;
      if ((event.target as HTMLElement).closest("button, a, input, select, textarea")) return;
      event.preventDefault(); // no text selection while dragging
      drag.current = { active: true, moved: false, x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop };
    },
    onMouseMove(event: MouseEvent) {
      const d = drag.current;
      const box = ref.current;
      if (!d.active || !box) return;
      const dx = event.clientX - d.x;
      const dy = event.clientY - d.y;
      if (Math.abs(dx) + Math.abs(dy) > 5) d.moved = true;
      if (d.moved) {
        box.scrollLeft = d.left - dx;
        box.scrollTop = d.top - dy;
      }
    },
    onMouseUp: stop,
    onMouseLeave: stop,
    onClickCapture(event: MouseEvent) {
      if (!drag.current.moved) return;
      drag.current.moved = false;
      event.stopPropagation();
    }
  };
}
