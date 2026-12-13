import { useMemo, useState } from "react";
import { AlertTriangle, Calendar, CheckCircle2, Flag, XCircle } from "lucide-react";
import type { TrackDoc, WorkspaceDoc } from "../types/v5";
import { addDaysISO, diffDays, formatShortDate } from "../utils/dates";
import { StatusBadge, THEME_STYLES, ThemeBadge } from "./ThemeBadge";

interface CalendarTimelineSvgProps {
  workspace: WorkspaceDoc;
  tracks: TrackDoc[];
  selectedTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
}

const SVG_HEIGHT = 440;
const TRUNK_Y = SVG_HEIGHT / 2; // 220
const MAX_OFFSET_Y = 165; // max distance above/below trunk
const LEFT_PAD = 110;
const RIGHT_PAD = 150;

function driftToY(driftScore: number, laneDirection: 1 | -1): number {
  // driftScore 10 -> near trunk, 100 -> far from trunk
  const clamped = Math.max(0, Math.min(100, driftScore));
  const offset = (clamped / 100) * MAX_OFFSET_Y;
  // laneDirection = 1 means ABOVE trunk (smaller Y), -1 means BELOW trunk (larger Y)
  return TRUNK_Y - laneDirection * offset;
}

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const p0 = points[i - 1];
    const p1 = points[i];
    const dx = (p1.x - p0.x) * 0.48;
    d += ` C ${p0.x + dx} ${p0.y}, ${p1.x - dx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function CalendarTimelineSvg({
  workspace,
  tracks,
  selectedTrackId,
  onSelectTrack,
}: CalendarTimelineSvgProps) {
  const [zoom, setZoom] = useState<"day" | "week">("day");
  const [hoveredTrackId, setHoveredTrackId] = useState<string | null>(null);

  const claimedTracks = useMemo(
    () => tracks.filter((t) => t.status !== "Queued" && t.startDate),
    [tracks]
  );

  // Determine calendar date span
  const { startDate, totalDays } = useMemo(() => {
    const allDates: string[] = [
      workspace.coreProblem.startDate || workspace.simulatedToday,
      workspace.coreProblem.targetDate || addDaysISO(workspace.simulatedToday, 14),
      workspace.simulatedToday,
    ];
    for (const t of claimedTracks) {
      if (t.startDate) allDates.push(t.startDate);
      if (t.targetDate) allDates.push(t.targetDate);
      for (const ci of t.checkIns) {
        if (ci.date) allDates.push(ci.date);
      }
    }
    allDates.sort();
    const minD = addDaysISO(allDates[0], -1);
    const maxD = addDaysISO(allDates[allDates.length - 1], 3);
    const span = Math.max(18, diffDays(minD, maxD));
    return { startDate: minD, totalDays: span };
  }, [workspace, claimedTracks]);

  const pxPerDay = zoom === "day" ? 44 : 20;
  const svgWidth = Math.max(
    860,
    LEFT_PAD + totalDays * pxPerDay + RIGHT_PAD
  );

  const dateToX = (iso: string) =>
    LEFT_PAD + Math.max(0, diffDays(startDate, iso)) * pxPerDay;

  const todayX = dateToX(workspace.simulatedToday);

  const dateTicks = useMemo(() => {
    const step = zoom === "day" ? 1 : 7;
    const ticks: Array<{ iso: string; x: number; label: string }> = [];
    for (let d = 0; d <= totalDays; d += step) {
      const iso = addDaysISO(startDate, d);
      ticks.push({
        iso,
        x: LEFT_PAD + d * pxPerDay,
        label: formatShortDate(iso),
      });
    }
    return ticks;
  }, [startDate, totalDays, zoom, pxPerDay]);

  const activeDetailTrack =
    tracks.find((t) => t.id === (hoveredTrackId ?? selectedTrackId)) ?? null;

  const coreStatusColor =
    workspace.coreProblem.status === "Resolved"
      ? "#10b981"
      : workspace.coreProblem.status === "Monitoring"
        ? "#0284c7"
        : "#0f172a";

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Calendar className="h-4 w-4 text-sky-600" />
            Horizontal Calendar Timeline &amp; Alignment Drift Map
          </h2>
          <p className="text-xs text-slate-500">
            X-Axis = Real Calendar Dates · Y-Axis = Alignment vs. Drift from the
            Core Business Problem (closer to center = stronger alignment)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setZoom("day")}
              className={`rounded-md px-2.5 py-1 transition ${
                zoom === "day"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Day Zoom
            </button>
            <button
              type="button"
              onClick={() => setZoom("week")}
              className={`rounded-md px-2.5 py-1 transition ${
                zoom === "week"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              Week Zoom
            </button>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-600" /> Simplify
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" /> Scale
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-teal-600" /> Boundary
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Drifting / Pivot
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-purple-600" /> Awaiting Approval
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Adopted into Process
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Ruled Out
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-amber-500 bg-white" />{" "}
          Missed Check-In
        </span>
      </div>

      {/* Scrollable Horizontal SVG Canvas */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/70">
        <svg
          width={svgWidth}
          height={SVG_HEIGHT}
          className="block select-none"
          role="img"
          aria-label="Horizontal Calendar Timeline and Alignment Drift Map"
        >
          {/* Calendar Grid Columns */}
          {dateTicks.map((tick) => (
            <g key={tick.iso}>
              <line
                x1={tick.x}
                y1={36}
                x2={tick.x}
                y2={SVG_HEIGHT - 16}
                stroke="#e2e8f0"
                strokeWidth={1}
              />
              <text
                x={tick.x}
                y={24}
                textAnchor="middle"
                fontSize={11}
                fill="#64748b"
                fontWeight={600}
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Drift Reference Bands */}
          <line
            x1={LEFT_PAD - 20}
            y1={TRUNK_Y - MAX_OFFSET_Y * 0.75}
            x2={svgWidth - 20}
            y2={TRUNK_Y - MAX_OFFSET_Y * 0.75}
            stroke="#fde68a"
            strokeDasharray="4 4"
            strokeWidth={1}
          />
          <line
            x1={LEFT_PAD - 20}
            y1={TRUNK_Y + MAX_OFFSET_Y * 0.75}
            x2={svgWidth - 20}
            y2={TRUNK_Y + MAX_OFFSET_Y * 0.75}
            stroke="#fde68a"
            strokeDasharray="4 4"
            strokeWidth={1}
          />
          <text x={14} y={TRUNK_Y - MAX_OFFSET_Y * 0.75 + 4} fontSize={10} fill="#b45309">
            High Drift (75+)
          </text>
          <text x={14} y={TRUNK_Y + MAX_OFFSET_Y * 0.75 + 4} fontSize={10} fill="#b45309">
            High Drift (75+)
          </text>

          {/* Center Horizontal Trunk: Core Business Problem */}
          <line
            x1={LEFT_PAD - 25}
            y1={TRUNK_Y}
            x2={svgWidth - 25}
            y2={TRUNK_Y}
            stroke={coreStatusColor}
            strokeWidth={5}
            strokeLinecap="round"
          />
          <rect
            x={10}
            y={TRUNK_Y - 22}
            width={92}
            height={44}
            rx={8}
            fill={coreStatusColor}
          />
          <text
            x={56}
            y={TRUNK_Y - 4}
            textAnchor="middle"
            fontSize={9}
            fontWeight={700}
            fill="#ffffff"
          >
            CORE PROBLEM
          </text>
          <text
            x={56}
            y={TRUNK_Y + 11}
            textAnchor="middle"
            fontSize={10}
            fontWeight={600}
            fill="#e2e8f0"
          >
            {workspace.coreProblem.status}
          </text>

          {/* Vertical Dashed TODAY Marker */}
          <line
            x1={todayX}
            y1={34}
            x2={todayX}
            y2={SVG_HEIGHT - 12}
            stroke="#ea580c"
            strokeWidth={2}
            strokeDasharray="6 4"
          />
          <rect
            x={todayX - 44}
            y={34}
            width={88}
            height={20}
            rx={10}
            fill="#ea580c"
          />
          <text
            x={todayX}
            y={48}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fill="#ffffff"
          >
            TODAY · {formatShortDate(workspace.simulatedToday)}
          </text>

          {/* Claimed Work Tracks */}
          {claimedTracks.map((track) => {
            const isDrifting =
              track.status === "Active" &&
              (track.driftScore >= 75 ||
                (track.targetDate !== "" &&
                  workspace.simulatedToday > track.targetDate));
            const isAdopted = track.status === "Adopted";
            const isRuledOut = track.status === "Ruled Out";
            const isAwaiting = track.status === "Awaiting Approval";
            const isSelected = track.id === selectedTrackId;

            const strokeColor = isAdopted
              ? "#10b981"
              : isRuledOut
                ? "#ef4444"
                : isAwaiting
                  ? "#9333ea"
                  : isDrifting
                    ? "#f59e0b"
                    : THEME_STYLES[track.theme].stroke;

            // Build curve control points starting from center trunk on startDate
            const startX = dateToX(track.startDate);
            const pts: Array<{
              x: number;
              y: number;
              type: string;
              date: string;
              note: string;
              drift: number;
            }> = [
              {
                x: startX,
                y: TRUNK_Y,
                type: "start",
                date: track.startDate,
                note: `Started by ${track.ownerName}`,
                drift: 0,
              },
            ];

            const sortedCheckIns = [...track.checkIns].sort((a, b) =>
              a.date.localeCompare(b.date)
            );

            for (const ci of sortedCheckIns) {
              const cx = dateToX(ci.date);
              let cy = driftToY(ci.driftScoreAfter, track.laneDirection);
              if (ci.type === "adopted") {
                cy = TRUNK_Y;
              } else if (ci.type === "approval-request") {
                cy = TRUNK_Y - track.laneDirection * 18;
              }
              pts.push({
                x: Math.max(cx, pts[pts.length - 1].x + 6),
                y: cy,
                type: ci.type,
                date: ci.date,
                note: ci.note,
                drift: ci.driftScoreAfter,
              });
            }

            // If Active and last check-in is before simulatedToday, extend smoothly to today
            const lastPt = pts[pts.length - 1];
            if (track.status === "Active" && todayX > lastPt.x + 8) {
              pts.push({
                x: todayX,
                y: driftToY(track.driftScore, track.laneDirection),
                type: "current",
                date: workspace.simulatedToday,
                note: `Current drift: ${track.driftScore}`,
                drift: track.driftScore,
              });
            }

            const pathD = buildSmoothPath(pts);
            const endPt = pts[pts.length - 1];
            const targetX = track.targetDate ? dateToX(track.targetDate) : null;

            return (
              <g
                key={track.id}
                className={`cursor-pointer ${isDrifting ? "drift-pulse" : ""}`}
                onClick={() => onSelectTrack(track.id)}
                onMouseEnter={() => setHoveredTrackId(track.id)}
                onMouseLeave={() => setHoveredTrackId(null)}
              >
                {/* Target Completion Date Flag */}
                {targetX !== null && (
                  <g opacity={0.8}>
                    <line
                      x1={targetX}
                      y1={endPt.y}
                      x2={targetX}
                      y2={endPt.y - track.laneDirection * 18}
                      stroke={strokeColor}
                      strokeWidth={1.5}
                      strokeDasharray="2 2"
                    />
                    <polygon
                      points={`${targetX},${endPt.y - track.laneDirection * 18} ${targetX + 12},${endPt.y - track.laneDirection * 13} ${targetX},${endPt.y - track.laneDirection * 8}`}
                      fill={strokeColor}
                    />
                  </g>
                )}

                {/* Track Curve */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 5 : 3.5}
                  strokeDasharray={isAwaiting ? "8 5" : undefined}
                  strokeLinecap="round"
                />

                {/* Event Nodes */}
                {pts.slice(1).map((pt, idx) => {
                  const isMissed = pt.type === "missed";
                  const isEnd = idx === pts.length - 2;
                  return (
                    <circle
                      key={idx}
                      cx={pt.x}
                      cy={pt.y}
                      r={isEnd ? 6.5 : 5}
                      fill={isMissed ? "#ffffff" : strokeColor}
                      stroke={isMissed ? "#f59e0b" : "#ffffff"}
                      strokeWidth={isMissed ? 2.5 : 2}
                    >
                      <title>{`${formatShortDate(pt.date)}: ${pt.note}`}</title>
                    </circle>
                  );
                })}

                {/* End Label Badge */}
                <g transform={`translate(${endPt.x + 10}, ${endPt.y - 10})`}>
                  <rect
                    x={0}
                    y={0}
                    width={132}
                    height={22}
                    rx={6}
                    fill={isSelected ? "#0f172a" : "#ffffff"}
                    stroke={strokeColor}
                    strokeWidth={1.5}
                  />
                  <text
                    x={6}
                    y={14}
                    fontSize={10}
                    fontWeight={700}
                    fill={isSelected ? "#ffffff" : "#0f172a"}
                  >
                    {isRuledOut
                      ? `[Ruled Out] ${track.ownerName ?? ""}`
                      : isAdopted
                        ? `✓ ${track.ownerName ?? ""} Adopted`
                        : isAwaiting
                          ? `Approval: ${track.ownerName ?? ""}`
                          : isDrifting
                            ? `⚠ ${track.ownerName ?? ""} (${track.driftScore})`
                            : `${track.ownerName ?? ""} · ${track.theme}`}
                  </text>
                </g>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected / Hovered Track Detail & Lesson Learned Strip */}
      {activeDetailTrack && (
        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <ThemeBadge theme={activeDetailTrack.theme} />
              <StatusBadge status={activeDetailTrack.status} />
              <span className="text-sm font-bold text-slate-900">
                {activeDetailTrack.title}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600">
              <span>
                Owner: <strong>{activeDetailTrack.ownerName ?? "Unclaimed"}</strong>
              </span>
              {activeDetailTrack.targetDate && (
                <span className="inline-flex items-center gap-1">
                  <Flag className="h-3 w-3 text-slate-400" />
                  Target: {formatShortDate(activeDetailTrack.targetDate)}
                </span>
              )}
              <span>
                Drift Score: <strong>{activeDetailTrack.driftScore}</strong>/100
              </span>
            </div>
          </div>

          {activeDetailTrack.status === "Ruled Out" &&
            activeDetailTrack.lessonLearnedNote && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <div>
                  <strong className="uppercase tracking-wide">
                    Lesson Learned:
                  </strong>{" "}
                  {activeDetailTrack.lessonLearnedNote}
                </div>
              </div>
            )}

          {activeDetailTrack.status === "Active" &&
            activeDetailTrack.driftScore >= 75 && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  <strong>Drifting Off Track:</strong> High drift score or missed
                  check-ins detected. Send a check-in via the SMS Simulator or
                  offer peer support.
                </span>
              </div>
            )}

          {activeDetailTrack.status === "Adopted" &&
            activeDetailTrack.approvalRequest?.reviewNote && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  <strong>Approved by {activeDetailTrack.approvalRequest.reviewedBy}:</strong>{" "}
                  {activeDetailTrack.approvalRequest.reviewNote}
                </span>
              </div>
            )}

          {activeDetailTrack.checkIns.length > 0 && (
            <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
              {activeDetailTrack.checkIns.map((ci) => (
                <div
                  key={ci.id}
                  className="min-w-[200px] shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px]"
                >
                  <div className="flex items-center justify-between font-semibold text-slate-700">
                    <span>{formatShortDate(ci.date)}</span>
                    <span className="uppercase text-slate-400">{ci.type}</span>
                  </div>
                  <p className="mt-1 text-slate-600">{ci.note}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
