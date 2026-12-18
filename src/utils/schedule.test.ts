import { describe, expect, it } from "vitest";
import type { ProcessSchedule } from "../types/process";
import { toDateOnlyISO } from "./dates";
import {
  advanceFromDueDate,
  computeNextDueDate,
  getNextScheduledDatesFrom,
} from "./schedule";

describe("Two-level recurrence schedule calculations", () => {
  it("1. completion process missed multiple days, then completed -> next = completion date + interval", () => {
    const schedule: ProcessSchedule = {
      frequency: "daily",
      interval: 3,
      recurrenceAnchor: "completion",
    };
    const next = computeNextDueDate({
      schedule,
      anchor: "completion",
      previousDueDate: "2026-12-01",
      completionDate: "2026-12-10",
    });
    expect(next).toBe("2026-12-13");
  });

  it("2. completion late-night completion -> local date rolls to next calendar day cleanly", () => {
    // Verify toDateOnlyISO uses local calendar date and advancing 1 day rolls cleanly
    const localDate = toDateOnlyISO("2026-12-18");
    expect(localDate).toBe("2026-12-18");
    const schedule: ProcessSchedule = {
      frequency: "daily",
      interval: 1,
      recurrenceAnchor: "completion",
    };
    expect(
      computeNextDueDate({
        schedule,
        anchor: "completion",
        previousDueDate: "2026-12-15",
        completionDate: localDate!,
      })
    ).toBe("2026-12-19");
  });

  it("3. calendar completed early -> previous due + interval", () => {
    const schedule: ProcessSchedule = {
      frequency: "weekly",
      interval: 1,
      dayOfWeek: 1, // Monday
      recurrenceAnchor: "calendar",
    };
    const next = computeNextDueDate({
      schedule,
      anchor: "calendar",
      previousDueDate: "2026-12-14", // Mon
      completionDate: "2026-12-10", // Thu (4 days early)
    });
    expect(next).toBe("2026-12-21");
  });

  it("4. calendar completed late -> previous due + interval (may remain overdue)", () => {
    const schedule: ProcessSchedule = {
      frequency: "daily",
      interval: 2,
      recurrenceAnchor: "calendar",
    };
    const next = computeNextDueDate({
      schedule,
      anchor: "calendar",
      previousDueDate: "2026-12-01",
      completionDate: "2026-12-10",
    });
    expect(next).toBe("2026-12-03");
  });

  it("5. calendar month-end: Jan 31 -> Feb 28 (2026) -> Mar 31; leap-year Feb 29 (2028) -> Mar 31", () => {
    const schedule: ProcessSchedule = {
      frequency: "monthly",
      interval: 1,
      monthlyRule: "specific-day",
      dayOfMonth: 31,
      recurrenceAnchor: "calendar",
    };
    const feb2026 = advanceFromDueDate(schedule, "2026-01-31");
    expect(feb2026).toBe("2026-02-28");
    const mar2026 = advanceFromDueDate(schedule, feb2026!);
    expect(mar2026).toBe("2026-03-31");

    // Leap year 2028
    const feb2028 = advanceFromDueDate(schedule, "2028-01-31");
    expect(feb2028).toBe("2028-02-29");
    const mar2028 = advanceFromDueDate(schedule, feb2028!);
    expect(mar2028).toBe("2028-03-31");
  });

  it("6. completion month-end preserves anchor day (complete Feb 28 from a 31st task -> Mar 31)", () => {
    const schedule: ProcessSchedule = {
      frequency: "monthly",
      interval: 1,
      monthlyRule: "specific-day",
      dayOfMonth: 31,
      recurrenceAnchor: "completion",
    };
    const next = computeNextDueDate({
      schedule,
      anchor: "completion",
      previousDueDate: "2026-01-31",
      completionDate: "2026-02-28",
    });
    expect(next).toBe("2026-03-31");
  });

  it("7. weekly interval: 2 and monthly interval: 2 stay on phase (regression)", () => {
    const biweekly: ProcessSchedule = {
      frequency: "weekly",
      interval: 2,
      dayOfWeek: 1, // Monday
    };
    expect(getNextScheduledDatesFrom(biweekly, "2026-12-14", 3)).toEqual([
      "2026-12-28",
      "2027-01-11",
      "2027-01-25",
    ]);

    const bimonthly: ProcessSchedule = {
      frequency: "monthly",
      interval: 2,
      monthlyRule: "specific-day",
      dayOfMonth: 15,
    };
    expect(getNextScheduledDatesFrom(bimonthly, "2026-01-15", 3)).toEqual([
      "2026-03-15",
      "2026-05-15",
      "2026-07-15",
    ]);
  });

  it("8. on-demand returns null", () => {
    const onDemand: ProcessSchedule = {
      frequency: "on-demand",
      interval: 1,
    };
    expect(advanceFromDueDate(onDemand, "2026-12-18")).toBeNull();
    expect(
      computeNextDueDate({
        schedule: onDemand,
        anchor: "completion",
        previousDueDate: "2026-12-18",
        completionDate: "2026-12-18",
      })
    ).toBeNull();
  });
});
