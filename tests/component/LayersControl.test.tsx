import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LayersControl } from "../../src/components/LayersControl";

function Harness({
  onChange = () => undefined,
  onMapClick = () => undefined,
  onAfterClick = () => undefined,
}: {
  onChange?: (on: boolean) => void;
  onMapClick?: () => void;
  onAfterClick?: () => void;
}) {
  const [on, setOn] = useState(false);
  return (
    <div>
      <input aria-label="Name filter" />
      <button type="button">Before</button>
      <LayersControl
        bobTravels={on}
        onBobTravelsChange={(next) => {
          setOn(next);
          onChange(next);
        }}
      />
      <button type="button" onClick={onAfterClick}>
        After
      </button>
      <div data-testid="star-map-canvas" onClick={onMapClick}>
        <span>map</span>
      </div>
    </div>
  );
}

describe("PDM-33 LayersControl", () => {
  afterEach(cleanup);

  it("is a labelled dialog button with a left tooltip and no badge when off", () => {
    render(<Harness />);
    const button = screen.getByRole("button", { name: "Map layers" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "layers-popover");
    expect(button.querySelector(".layers-badge")).toBeNull();
    expect(screen.getByRole("tooltip")).toHaveTextContent("Layers (L)");
  });

  it("opens on click, focuses the switch, toggles it and shows the badge", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "Map layers" }));
    const dialog = screen.getByRole("dialog", { name: "Map layers" });
    expect(dialog).toHaveTextContent("Layers");
    expect(dialog).toHaveTextContent("Bob exploration");
    expect(dialog).not.toHaveTextContent("Bob travels");
    expect(dialog.querySelector(".layers-row-hint")).toBeNull();
    expect(dialog).not.toHaveTextContent(/base map|stars & systems/i);
    const toggle = screen.getByRole("switch", { name: "Bob exploration" });
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).not.toHaveAccessibleDescription();
    await user.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    const button = screen.getByRole("button", {
      name: "Map layers, Bob exploration on",
    });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button.querySelector(".layers-badge")).not.toBeNull();
  });

  it("toggles with L, closes with Escape and returns focus to the button", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.keyboard("l");
    expect(screen.getByRole("dialog", { name: "Map layers" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Map layers" })).toHaveFocus();
    await user.keyboard("L");
    expect(screen.getByRole("dialog")).toBeVisible();
    await user.keyboard("l");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Map layers" })).toHaveFocus();
  });

  it("ignores L while typing or while another dialog is open", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness />);
    await user.click(screen.getByRole("textbox", { name: "Name filter" }));
    await user.keyboard("l");
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(
      <>
        <Harness />
        <div role="dialog" aria-label="What's new" />
      </>,
    );
    screen.getByRole("button", { name: "Before" }).focus();
    await user.keyboard("l");
    expect(
      screen.queryByRole("dialog", { name: "Map layers" }),
    ).not.toBeInTheDocument();
  });

  it("traps focus inside the popover while it is open", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.keyboard("l");
    const last = screen.getByRole("switch", { name: "Playback controls" });
    const next = screen.getByRole("switch", { name: "Star names" });
    const toggle = screen.getByRole("switch", { name: "Bob exploration" });
    expect(toggle).toHaveFocus();
    await user.tab();
    expect(next).toHaveFocus();
    screen.getByRole("button", { name: "Close layers" }).focus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Close layers" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Map layers" })).toHaveFocus();
  });

  it("closes on a click outside", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Map layers" }));
    await user.click(screen.getByRole("button", { name: "After" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a map tap that dismisses the popover does not also click the map", () => {
    const onMapClick = vi.fn();
    render(<Harness onMapClick={onMapClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Map layers" }));
    const map = screen.getByText("map");
    fireEvent.pointerDown(map);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.pointerUp(map);
    fireEvent.click(map);
    expect(onMapClick).not.toHaveBeenCalled();
    fireEvent.click(map);
    expect(onMapClick).toHaveBeenCalledTimes(1);
  });

  it("a dismissing map tap without a click cannot swallow a later button tap", () => {
    vi.useFakeTimers();
    try {
      const onAfterClick = vi.fn();
      const onMapClick = vi.fn();
      render(<Harness onAfterClick={onAfterClick} onMapClick={onMapClick} />);
      const after = screen.getByRole("button", { name: "After" });
      const map = screen.getByText("map");
      // Cancelled tap (e.g. a pan): no click follows.
      fireEvent.click(screen.getByRole("button", { name: "Map layers" }));
      fireEvent.pointerDown(map);
      vi.advanceTimersByTime(1);
      fireEvent.pointerCancel(map);
      fireEvent.click(after);
      expect(onAfterClick).toHaveBeenCalledTimes(1);
      fireEvent.click(map);
      expect(onMapClick).toHaveBeenCalledTimes(1);
      // Tap with no click at all: a button click right after still lands.
      fireEvent.click(screen.getByRole("button", { name: "Map layers" }));
      fireEvent.pointerDown(map);
      vi.advanceTimersByTime(1);
      fireEvent.click(after);
      expect(onAfterClick).toHaveBeenCalledTimes(2);
      // The next pointerdown ends the suppression too.
      fireEvent.click(screen.getByRole("button", { name: "Map layers" }));
      fireEvent.pointerDown(map);
      vi.advanceTimersByTime(1);
      fireEvent.pointerDown(map);
      fireEvent.click(map);
      expect(onMapClick).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
