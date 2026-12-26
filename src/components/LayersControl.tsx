import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { CloseIcon } from "./icons";
import { useFocusAfterCommit } from "./useFocusAfterCommit";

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
 * compact popover with overlay switches (today only "Bob exploration"). `L`
 * toggles the popover unless typing or another dialog is open; Escape and
 * Close return focus to the button; focus is trapped while it is open; a
 * click on the map closes it without changing the map selection. Toggling a
 * layer never moves the camera or either ceiling.
 */
const MAP_CANVAS = '[data-testid="star-map-canvas"]';

function onMap(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(MAP_CANVAS) !== null;
}

/**
 * The tap that dismissed the popover must not also pick or clear the map
 * selection: swallow the rest of that map tap (its pointerup and click). Only
 * map events are swallowed, and the suppression ends at the click, a
 * pointercancel, the next pointerdown, or after 600 ms, whichever comes first,
 * so a tap that never produced a click cannot eat a later button tap.
 */
function suppressMapTap(): void {
  let stopped = false;
  let timer = 0;
  const stop = () => {
    stopped = true;
    window.clearTimeout(timer);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("click", onClick, true);
    window.removeEventListener("pointercancel", stop, true);
    window.removeEventListener("pointerdown", stop, true);
  };
  const onUp = (event: Event) => {
    if (onMap(event.target)) event.stopPropagation();
  };
  const onClick = (event: Event) => {
    if (onMap(event.target)) {
      event.stopPropagation();
      event.preventDefault();
    }
    stop();
  };
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("click", onClick, true);
  window.addEventListener("pointercancel", stop, true);
  // Registered after the dismissing pointerdown has finished dispatching.
  window.setTimeout(() => {
    if (!stopped) window.addEventListener("pointerdown", stop, true);
  }, 0);
  timer = window.setTimeout(stop, 600);
}

export function LayersControl({
  bobTravels,
  onBobTravelsChange,
  starNames = true,
  starLabels = true,
  labelIconLegend = false,
  playbackControls = true,
  onLayerChange,
}: {
  bobTravels: boolean;
  onBobTravelsChange: (on: boolean) => void;
  starNames?: boolean;
  starLabels?: boolean;
  labelIconLegend?: boolean;
  playbackControls?: boolean;
  onLayerChange?: (
    name: "starNames" | "starLabels" | "labelIconLegend" | "playbackControls",
    on: boolean,
  ) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Focus returns to the Layers button in the commit that closes the popover,
  // not on a timer or mid-event, so the browser keeps the modality of the
  // dismissal (useFocusAfterCommit).
  const focusAfterCommit = useFocusAfterCommit(open);
  const close = useCallback(
    (returnFocus: boolean) => {
      setOpen(false);
      if (returnFocus) focusAfterCommit(() => button.current);
    },
    [focusAfterCommit],
  );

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

  // Initial focus is the layer switch (the first control; the dialog has no
  // close-first tab stop), set in the opening commit's layout phase.
  useLayoutEffect(() => {
    if (!open) return;
    popover.current?.querySelector<HTMLElement>('[role="switch"]')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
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
      if (onMap(target)) {
        event.stopPropagation();
        suppressMapTap();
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
        aria-label={
          bobTravels ? "Map layers, Bob exploration on" : "Map layers"
        }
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
                Bob exploration
              </span>
            </div>
            <button
              type="button"
              role="switch"
              className="layers-switch"
              aria-checked={bobTravels}
              aria-labelledby={titleId}
              onClick={() => onBobTravelsChange(!bobTravels)}
            >
              <span className="layers-switch-thumb" aria-hidden="true" />
            </button>
          </div>
          <p className="eyebrow layers-group">Map labels</p>
          <LayerRow
            title="Star names"
            checked={starNames}
            icon="names"
            onChange={(on) => onLayerChange?.("starNames", on)}
          />
          <LayerRow
            title="Star labels"
            checked={starLabels}
            icon="labels"
            onChange={(on) => onLayerChange?.("starLabels", on)}
          />
          <p className="eyebrow layers-group">Overlays</p>
          <LayerRow
            title="Label-icon legend"
            checked={starLabels && labelIconLegend}
            icon="legend"
            disabled={!starLabels}
            description="Turn on Star labels to use the legend."
            onChange={(on) => onLayerChange?.("labelIconLegend", on)}
          />
          <LayerRow
            title="Playback controls"
            checked={playbackControls}
            icon="playback"
            onChange={(on) => onLayerChange?.("playbackControls", on)}
          />
        </div>
      )}
    </div>
  );
}

function LayerRow({
  title,
  checked,
  icon,
  disabled = false,
  description,
  onChange,
}: {
  title: string;
  checked: boolean;
  icon: "names" | "labels" | "legend" | "playback";
  disabled?: boolean;
  description?: string;
  onChange: (on: boolean) => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <div className={"layers-row" + (disabled ? " is-disabled" : "")}>
      <span className="layers-row-glyph" aria-hidden="true">
        {icon === "names"
          ? "T"
          : icon === "labels"
            ? "▣"
            : icon === "legend"
              ? "☰"
              : "▶"}
      </span>
      <div className="layers-row-text">
        <span id={titleId} className="layers-row-title">
          {title}
        </span>
        {disabled && description && (
          <span id={descriptionId} className="visually-hidden">
            {description}
          </span>
        )}
      </div>
      <button
        type="button"
        role="switch"
        className="layers-switch"
        aria-checked={checked}
        aria-labelledby={titleId}
        aria-disabled={disabled || undefined}
        aria-describedby={disabled && description ? descriptionId : undefined}
        onClick={() => {
          if (disabled) return;
          onChange(!checked);
        }}
      >
        <span className="layers-switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}
