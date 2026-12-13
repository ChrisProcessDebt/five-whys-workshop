import type { CheckInCadence } from "../types/v5";

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function diffDays(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.slice(0, 10).split("-").map(Number);
  const [ey, em, ed] = endIso.slice(0, 10).split("-").map(Number);
  const start = Date.UTC(sy, sm - 1, sd);
  const end = Date.UTC(ey, em - 1, ed);
  return Math.round((end - start) / 86_400_000);
}

export function formatShortDate(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function cadenceToDays(cadence: CheckInCadence): number {
  switch (cadence) {
    case "Daily":
      return 1;
    case "Every 3 Days":
      return 3;
    case "Weekly":
      return 7;
  }
}

export function nextCadenceDate(
  fromIso: string,
  cadence: CheckInCadence
): string {
  return addDaysISO(fromIso, cadenceToDays(cadence));
}

export function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function generateId(prefix = "id"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

export function buildSmsCheckInMessage(params: {
  ownerName: string;
  theme: string;
  trackTitle: string;
  targetDate: string;
  approvalRequired?: boolean;
}): string {
  const doneLabel = params.approvalRequired
    ? "4 (Finished - request approval)"
    : "4 (Finished - adopt into process)";
  return `Hi ${params.ownerName}, quick check-in on your ${params.theme} track: '${params.trackTitle}' (Target: ${formatShortDate(params.targetDate)}). How is it going? Reply: 1 (On track), 2 (Running into friction), 3 (Permanently blocked - rule this out), or ${doneLabel} + a quick note.`;
}
