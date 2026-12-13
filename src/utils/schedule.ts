import type { ProcessSchedule } from "../types/process";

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

  switch (schedule.frequency) {
    case "on-demand":
      return "On Demand";
    case "daily":
      return interval === 1 ? "Every day" : `Every ${interval} days`;
    case "weekdays":
      return "Every weekday (Mon–Fri)";
    case "weekly": {
      const dayName = WEEKDAY_NAMES[schedule.dayOfWeek ?? 2] ?? "Tuesday";
      return interval === 1
        ? `Every ${dayName}`
        : `Every ${interval} weeks on ${dayName}`;
    }
    case "monthly": {
      const prefix = interval === 1 ? "Every month" : `Every ${interval} months`;
      if (schedule.monthlyRule === "last-day") {
        return `Last day · ${prefix}`;
      }
      if (schedule.monthlyRule === "specific-day") {
        return `${ordinal(schedule.dayOfMonth ?? 1)} · ${prefix}`;
      }
      return `1st day · ${prefix}`;
    }
    case "quarterly": {
      if (schedule.monthlyRule === "last-day") return "Last day of quarter";
      if (schedule.monthlyRule === "specific-day") {
        return `${ordinal(schedule.dayOfMonth ?? 1)} of every quarter`;
      }
      return "1st day of every quarter";
    }
  }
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
