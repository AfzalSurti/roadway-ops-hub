import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PlanDatesCell } from "@/components/substaff/PlanDatesCell";
import type { SubStaffPlanRow } from "@/lib/domain";
import { formatDayList, parseDayList } from "@/lib/sub-staff-ui";

describe("day lists", () => {
  it("reads separate dates and ranges", () => {
    expect(parseDayList("01,10, 15,20", 31)).toEqual([1, 10, 15, 20]);
    expect(parseDayList("20 10 - 12, 11", 31)).toEqual([10, 11, 12, 20]);
    expect(parseDayList("", 31)).toEqual([]);
  });
  it("refuses dates outside the month", () => {
    for (const bad of ["0", "31", "5-2", "abc"]) expect(parseDayList(bad, 30)).toBeNull();
  });
  it("writes them back", () => {
    expect(formatDayList([20, 1, 10, 11, 12])).toBe("01, 10-12, 20");
  });
});

describe("PlanDatesCell", () => {
  const row = {
    assignment: { id: "a1" },
    metrics: { currentPhase: "CONSTRUCTION" },
    schedule: {
      ranges: [{ from: "2026-12-01T12:00:00.000Z", to: "2026-12-14T12:00:00.000Z" }],
      days: 14,
      manual: false,
      overlap: false
    }
  } as unknown as SubStaffPlanRow;

  it("starts from the laid-out dates and saves any dates picked", () => {
    const onSave = vi.fn();
    render(<PlanDatesCell row={row} year={2026} month={12} onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: /01–14 Dec/ }));
    const input = screen.getByLabelText("Dates of the month");
    expect(input).toHaveValue("01-14");
    fireEvent.change(input, { target: { value: "01, 10, 15" } });
    fireEvent.click(screen.getByRole("button", { name: "20" }));
    fireEvent.click(screen.getByRole("button", { name: /Save 4 day/ }));
    expect(onSave).toHaveBeenCalledWith("a1", [1, 10, 15, 20]);
  });
});
