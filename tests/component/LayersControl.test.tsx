import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LayersControl } from "../../src/components/LayersControl";

function Harness({
  onChange = () => undefined,
}: {
  onChange?: (on: boolean) => void;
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
      <button type="button">After</button>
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
    expect(dialog).not.toHaveTextContent(/base map|stars & systems/i);
    const toggle = screen.getByRole("switch", { name: "Bob travels" });
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toHaveAccessibleDescription("Bob exploration");
    await user.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    const button = screen.getByRole("button", {
      name: "Map layers, Bob travels on",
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
    const close = screen.getByRole("button", { name: "Close layers" });
    const toggle = screen.getByRole("switch", { name: "Bob travels" });
    expect(toggle).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
    await user.tab({ shift: true });
    expect(toggle).toHaveFocus();
    await user.tab({ shift: true });
    expect(close).toHaveFocus();
    await user.click(close);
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
});
