import type {
  ProcessDoc,
  ProcessSchedule,
  RecurrenceAnchor,
  RecurrenceAnchorSetting,
} from "../types/process";
import { addDaysISO } from "./dates";

export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const DEFAULT_SCHEDULE: ProcessSchedule = {
  frequency: "weekly",
  interval: 1,
  dayOfWeek: 2, // Tuesday
  monthlyRule: "first-day",
  dayOfMonth: 1,
};

function toIsoUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export function formatScheduleSummary(schedule?: ProcessSchedule): string {
  if (!schedule) return "On Demand";
  const interval = Math.max(1, Math.round(schedule.interval || 1));
  const anchorSuffix =
    schedule.recurrenceAnchor === "completion"
      ? " · After completion"
      : " · Fixed schedule";

  switch (schedule.frequency) {
    case "on-demand":
      return "On Demand";
    case "daily":
      return `${interval === 1 ? "Every day" : `Every ${interval} days`}${anchorSuffix}`;
    case "weekdays":
      return `Every weekday (Mon–Fri)${anchorSuffix}`;
    case "weekly": {
      const dayName = WEEKDAY_NAMES[schedule.dayOfWeek ?? 2] ?? "Tuesday";
      const base =
        interval === 1
          ? `Every ${dayName}`
          : `Every ${interval} weeks on ${dayName}`;
      return `${base}${anchorSuffix}`;
    }
    case "monthly": {
      const prefix = interval === 1 ? "Every month" : `Every ${interval} months`;
      if (schedule.monthlyRule === "last-day") {
        return `Last day · ${prefix}${anchorSuffix}`;
      }
      if (schedule.monthlyRule === "specific-day") {
        return `${ordinal(schedule.dayOfMonth ?? 1)} · ${prefix}${anchorSuffix}`;
      }
      return `1st day · ${prefix}${anchorSuffix}`;
    }
    case "quarterly": {
      if (schedule.monthlyRule === "last-day") {
        return `Last day of quarter${anchorSuffix}`;
      }
      if (schedule.monthlyRule === "specific-day") {
        return `${ordinal(schedule.dayOfMonth ?? 1)} of every quarter${anchorSuffix}`;
      }
      return `1st day of every quarter${anchorSuffix}`;
    }
  }
}

export function resolveAnchor(
  item: { recurrenceAnchor?: RecurrenceAnchorSetting } | undefined,
  process: Pick<ProcessDoc, "schedule">
): RecurrenceAnchor {
  if (item?.recurrenceAnchor && item.recurrenceAnchor !== "inherit") {
    return item.recurrenceAnchor;
  }
  return process.schedule?.recurrenceAnchor ?? "calendar";
}

/**
 * Strictly-next date advancement primitive.
 * Always returns a date strictly after `dueIso` (or null for on-demand),
 * preserving phase for interval > 1 and preserving original month-end anchor days.
 */
export function advanceFromDueDate(
  schedule: ProcessSchedule | undefined,
  dueIso: string
): string | null {
  if (!schedule || schedule.frequency === "on-demand") {
    return null;
  }
  const interval = Math.max(1, Math.round(schedule.interval || 1));
  const baseDate = parseIsoUtc(dueIso);

  if (schedule.frequency === "daily") {
    return addDaysISO(dueIso, interval);
  }

  if (schedule.frequency === "weekdays") {
    const cursor = new Date(baseDate.getTime());
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    while (cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6) {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return toIsoUtc(cursor);
  }

  if (schedule.frequency === "weekly") {
    const targetDow = schedule.dayOfWeek ?? 2;
    const currentDow = baseDate.getUTCDay();
    // Strictly after dueIso: if already on targetDow, advance 7 days
    const rawDiff = (targetDow - currentDow + 7) % 7;
    const daysToNext = rawDiff === 0 ? 7 : rawDiff;
    const totalDays = daysToNext + 7 * (interval - 1);
    return addDaysISO(dueIso, totalDays);
  }

  // Monthly or Quarterly: re-apply original dayOfMonth / last-day in target month (no Feb-28 drift)
  const stepMonths =
    schedule.frequency === "quarterly" ? 3 * interval : interval;
  let year = baseDate.getUTCFullYear();
  let month = baseDate.getUTCMonth() + stepMonths;
  year += Math.floor(month / 12);
  month = month % 12;
  return toIsoUtc(resolveMonthDate(year, month, schedule));
}

export function computeNextDueDate(params: {
  schedule: ProcessSchedule | undefined;
  anchor: RecurrenceAnchor;
  previousDueDate: string;
  completionDate: string; // local YYYY-MM-DD
}): string | null {
  const base =
    params.anchor === "completion"
      ? params.completionDate
      : params.previousDueDate;
  return advanceFromDueDate(params.schedule, base);
}

/**
 * Generates `count` strictly-next scheduled dates starting from `previousDueDate`
 * without resetting phase for interval > 1.
 */
export function getNextScheduledDatesFrom(
  schedule: ProcessSchedule | undefined,
  previousDueDate: string,
  count = 4
): string[] {
  if (!schedule || schedule.frequency === "on-demand") return [];
  const out: string[] = [];
  let cursor = previousDueDate;
  for (let i = 0; i < count; i++) {
    const next = advanceFromDueDate(schedule, cursor);
    if (!next) break;
    out.push(next);
    cursor = next;
  }
  return out;
}

function resolveMonthDate(
  year: number,
  monthIndex: number,
  schedule: ProcessSchedule
): Date {
  const lastDayOfMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  if (schedule.monthlyRule === "last-day") {
    return new Date(Date.UTC(year, monthIndex, lastDayOfMonth));
  }
  if (schedule.monthlyRule === "specific-day") {
    const target = Math.max(
      1,
      Math.min(lastDayOfMonth, Math.round(schedule.dayOfMonth ?? 1))
    );
    return new Date(Date.UTC(year, monthIndex, target));
  }
  return new Date(Date.UTC(year, monthIndex, 1));
}

/**
 * Generates the next `count` recurring Launch Dates (YYYY-MM-DD)
 * on or after `fromIso`.
 */
export function getNextScheduledDates(
  schedule: ProcessSchedule | undefined,
  fromIso: string,
  count = 4
): string[] {
  const start = parseIsoUtc(fromIso);
  if (!schedule || schedule.frequency === "on-demand") {
    return [toIsoUtc(start)];
  }

  const interval = Math.max(1, Math.round(schedule.interval || 1));
  const dates: string[] = [];

  if (schedule.frequency === "daily") {
    const cursor = new Date(start.getTime());
    for (let i = 0; i < count; i++) {
      dates.push(toIsoUtc(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + interval);
    }
    return dates;
  }

  if (schedule.frequency === "weekdays") {
    const cursor = new Date(start.getTime());
    while (dates.length < count) {
      const dow = cursor.getUTCDay();
      if (dow >= 1 && dow <= 5) {
        dates.push(toIsoUtc(cursor));
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return dates;
  }

  if (schedule.frequency === "weekly") {
    const targetDow = schedule.dayOfWeek ?? 2;
    const cursor = new Date(start.getTime());
    const diff = (targetDow - cursor.getUTCDay() + 7) % 7;
    cursor.setUTCDate(cursor.getUTCDate() + diff);
    for (let i = 0; i < count; i++) {
      dates.push(toIsoUtc(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 7 * interval);
    }
    return dates;
  }

  // Monthly or Quarterly
  const stepMonths = schedule.frequency === "quarterly" ? 3 * interval : interval;
  let year = start.getUTCFullYear();
  let month = start.getUTCMonth();

  let candidate = resolveMonthDate(year, month, schedule);
  if (candidate.getTime() < start.getTime()) {
    month += 1;
    if (month > 11) {
      year += Math.floor(month / 12);
      month = month % 12;
    }
    candidate = resolveMonthDate(year, month, schedule);
  }

  for (let i = 0; i < count; i++) {
    dates.push(toIsoUtc(candidate));
    month += stepMonths;
    year += Math.floor(month / 12);
    month = month % 12;
    candidate = resolveMonthDate(year, month, schedule);
  }

  return dates;
}
