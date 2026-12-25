import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DateLink } from "../../src/components/DateLink";
import { deriveDatePoints } from "../../src/narrative/date-points";

afterEach(cleanup);

const points = deriveDatePoints([
  { date: "2016", source_chapters: ["1.1"] },
  { date: "2133-07-05", source_chapters: ["1.2"] },
  { date: "2133-07", source_chapters: ["1.3"] },
  { date: "2133-08", source_chapters: ["1.4"] },
]);

describe("DateLink", () => {
  it("links month, day-precision (to its month point), and year-only dates up to Read through", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <div>
        <DateLink
          date="2133-08"
          datePoints={points}
          onDatePointSelect={onSelect}
        />
        <DateLink
          date="2133-07-05"
          datePoints={points}
          onDatePointSelect={onSelect}
        />
        <DateLink
          date="2016"
          datePoints={points}
          onDatePointSelect={onSelect}
        />
      </div>,
    );

    await user.click(screen.getByRole("button", { name: "August 2133" }));
    expect(onSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "2133-08" }),
    );

    await user.click(screen.getByRole("button", { name: "5 July 2133" }));
    expect(onSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "2133-07" }),
    );

    await user.click(screen.getByRole("button", { name: "2016" }));
    expect(onSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "2016" }),
    );
  });

  it("renders dates outside Read through as plain text with no link", () => {
    const onSelect = vi.fn();
    render(
      <div>
        <span>
          <DateLink
            date="2140-03"
            datePoints={points}
            onDatePointSelect={onSelect}
          />
        </span>
        <span>
          <DateLink
            date="1980"
            datePoints={points}
            onDatePointSelect={onSelect}
          />
        </span>
      </div>,
    );
    expect(screen.getByText("March 2140")).toBeInTheDocument();
    expect(screen.getByText("1980")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("links a year-only date that is not itself a point to the earliest visible point in that year", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <div>
        <span>
          <DateLink
            date="2133"
            datePoints={points}
            onDatePointSelect={onSelect}
          />
        </span>
        <span>
          <DateLink
            date="2145"
            datePoints={points}
            onDatePointSelect={onSelect}
          />
        </span>
      </div>,
    );
    // 2133 has month points (July, August) but no year-only point.
    await user.click(screen.getByRole("button", { name: "2133" }));
    expect(onSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ key: "2133-07" }),
    );
    // 2145 has no visible point, so it stays plain text.
    expect(screen.getByText("2145")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
