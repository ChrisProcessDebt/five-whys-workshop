import type { TrackStatus, TrackTheme } from "../types/v5";

export const THEME_STYLES: Record<
  TrackTheme,
  { badge: string; stroke: string; label: string; description: string }
> = {
  Simplify: {
    badge: "bg-sky-100 text-sky-800 border-sky-200",
    stroke: "#0284c7",
    label: "Simplify Track",
    description: "Removes process steps and clutter",
  },
  Scale: {
    badge: "bg-indigo-100 text-indigo-800 border-indigo-200",
    stroke: "#4f46e5",
    label: "Scale Track",
    description: "Builds repeatability, templates, or automation",
  },
  Boundary: {
    badge: "bg-teal-100 text-teal-800 border-teal-200",
    stroke: "#0d9488",
    label: "Boundary Track",
    description: "Sets clear limits, SLAs, or decision rules",
  },
  Pivot: {
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    stroke: "#d97706",
    label: "Pivot Track",
    description: "AI-suggested replacement after a dead end",
  },
};

export function ThemeBadge({ theme }: { theme: TrackTheme }) {
  const style = THEME_STYLES[theme];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.badge}`}
    >
      {style.label}
    </span>
  );
}

export function StatusBadge({ status }: { status: TrackStatus }) {
  const map: Record<TrackStatus, { classes: string; label: string }> = {
    Queued: {
      classes: "bg-slate-100 text-slate-700 border-slate-200",
      label: "Queued",
    },
    Active: {
      classes: "bg-sky-50 text-sky-700 border-sky-200",
      label: "Active",
    },
    "Awaiting Sign-Off": {
      classes: "bg-purple-100 text-purple-800 border-purple-300",
      label: "Awaiting Sign-Off",
    },
    Adopted: {
      classes: "bg-emerald-100 text-emerald-800 border-emerald-300",
      label: "Adopted into Process",
    },
    "Ruled Out": {
      classes: "bg-red-100 text-red-800 border-red-300",
      label: "Ruled Out (Blocked)",
    },
  };
  const item = map[status];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${item.classes}`}
    >
      {item.label}
    </span>
  );
}
