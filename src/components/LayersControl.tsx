import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { CloseIcon } from "./icons";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("input, textarea, select, [contenteditable]"));
}

/** Another visible dialog (What's new, About, picker, Search, Menu, …). */
function hasOtherDialog(own: HTMLElement | null): boolean {
  for (const dialog of document.querySelectorAll<HTMLElement>(
    '[role="dialog"], [role="alertdialog"]',
  )) {
    if (dialog === own) continue;
    if (dialog.getAttribute("aria-label") === "Selected object") continue;
    if (dialog.hidden) continue;
    const style = window.getComputedStyle(dialog);
    if (style.display === "none" || style.visibility === "hidden") continue;
    return true;
  }
  return false;
}

function focusables(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>(
      'button:not(:disabled), [href], input:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ),
  ];
}

export function LayersIcon() {
  return (
    <svg className="layers-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5 4.8 9 12 13l7.2-4L12 5Z" />
      <path d="M4.8 12 12 16l7.2-4" />
      <path d="M4.8 15 12 19l7.2-4" />
    </svg>
  );
}

function RouteGlyph() {
  return (
    <svg className="layers-row-icon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5" cy="18" r="2" />
      <circle cx="19" cy="6" r="2" />
      <path d="M6.6 16.6C9 10 14 13 17.4 7.4" />
    </svg>
  );
}

/**
 * PDM-33 Map Layers control: a 44×44 button in the top-right map stack and a
 * compact popover with overlay switches (today only "Bob travels"). `L`
 * toggles the popover unless typing or another dialog is open; Escape and
 * Close return focus to the button; focus is trapped while it is open; a
 * click on the map closes it without changing the map selection. Toggling a
 * layer never moves the camera or either ceiling.
 */
export function LayersControl({
  bobTravels,
  onBobTravelsChange,
}: {
  bobTravels: boolean;
  onBobTravelsChange: (on: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const hintId = useId();

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) button.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "l" && event.key !== "L") return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.defaultPrevented) return;
      if (
        isEditableTarget(event.target) ||
        isEditableTarget(document.activeElement)
      )
        return;
      if (hasOtherDialog(popover.current)) return;
      event.preventDefault();
      if (open) close(true);
      else setOpen(true);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close, open]);

  useEffect(() => {
    if (!open) return;
    popover.current?.querySelector<HTMLElement>('[role="switch"]')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Close only the popover, not a parent sheet or panel.
        event.preventDefault();
        event.stopImmediatePropagation();
        close(true);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        !target ||
        popover.current?.contains(target) ||
        button.current?.contains(target)
      )
        return;
      close(false);
      // A click on the map only dismisses the popover: it must not pick or
      // clear the map selection.
      if (
        target instanceof Element &&
        target.closest('[data-testid="star-map-canvas"]')
      ) {
        event.stopPropagation();
        const swallowClick = (click: Event) => {
          click.stopPropagation();
          click.preventDefault();
        };
        const swallowUp = (up: Event) => up.stopPropagation();
        window.addEventListener("pointerup", swallowUp, {
          capture: true,
          once: true,
        });
        window.addEventListener("click", swallowClick, {
          capture: true,
          once: true,
        });
        window.setTimeout(() => {
          window.removeEventListener("pointerup", swallowUp, true);
          window.removeEventListener("click", swallowClick, true);
        }, 600);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [close, open]);

  const trapFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab" || !popover.current) return;
    const items = focusables(popover.current);
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items.at(-1)!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="map-control layers-control">
      <button
        ref={button}
        type="button"
        className={`reset-view layers-button${bobTravels ? " active" : ""}`}
        aria-label={bobTravels ? "Map layers, Bob travels on" : "Map layers"}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="layers-popover"
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        <LayersIcon />
        {bobTravels && <span className="layers-badge" aria-hidden="true" />}
      </button>
      {!open && (
        <span className="reset-view-tooltip" role="tooltip">
          Layers (L)
        </span>
      )}
      {open && (
        <div
          ref={popover}
          id="layers-popover"
          className="layers-popover"
          role="dialog"
          aria-label="Map layers"
          onKeyDown={trapFocus}
        >
          <div className="layers-popover-header">
            <p className="eyebrow">Layers</p>
            <button
              type="button"
              className="layers-close"
              aria-label="Close layers"
              onClick={() => close(true)}
            >
              <CloseIcon />
            </button>
          </div>
          <div className="layers-row">
            <RouteGlyph />
            <div className="layers-row-text">
              <span id={titleId} className="layers-row-title">
                Bob travels
              </span>
              <span id={hintId} className="layers-row-hint">
                Bob exploration
              </span>
            </div>
            <button
              type="button"
              role="switch"
              className="layers-switch"
              aria-checked={bobTravels}
              aria-labelledby={titleId}
              aria-describedby={hintId}
              onClick={() => onBobTravelsChange(!bobTravels)}
            >
              <span className="layers-switch-thumb" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
