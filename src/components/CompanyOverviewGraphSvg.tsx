import { useMemo, useState } from "react";
import { Layers } from "lucide-react";
import type { ProcessDoc, ProcessRunDoc } from "../types/process";
import {
  addDaysISO,
  diffDays,
  formatShortDate,
  toDateOnlyISO,
  todayISO,
} from "../utils/dates";

export interface CompanyProcessTreeItem {
  process: ProcessDoc;
  runs: ProcessRunDoc[];
  nextOpenDate: string | null;
}

interface CompanyOverviewGraphSvgProps {
  companyName: string;
  trees: CompanyProcessTreeItem[];
  onSelectRun: (runId: string) => void;
  onStartUpcoming: (proc: ProcessDoc, launchDate: string) => void;
}

interface HoverInfo {
  title: string;
  subtitle: string;
  badge: string;
  color: string;
}

const COMPANY_Y = 36;
const FIRST_LANE_Y = 60;
const LANE_GAP = 16; // Ultra-tight for scaling to dozens/hundreds of processes
const LEFT_PAD = 16;
const RIGHT_PAD = 24;

const LANE_COLORS = [
  "#0284c7",
  "#4f46e5",
  "#0d9488",
  "#d97706",
  "#059669",
  "#db2777",
  "#7c3aed",
];

function cubicCurve(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(12, (x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function getProcessOffsetSpan(proc: ProcessDoc): { min: number; max: number } {
  const offsets = [
    0,
    ...proc.streams.flatMap((s) => [
      s.dayOffset,
      ...s.tasks.map((t) => t.dayOffset),
    ]),
  ];
  return {
    min: Math.min(...offsets),
    max: Math.max(...offsets),
  };
}

function getRunCompletedDate(run: ProcessRunDoc, today: string): string | null {
  if (run.status !== "Completed") return null;
  const direct = toDateOnlyISO(run.completedAt);
  if (direct) return direct;
  const dates: string[] = [];
  for (const st of Object.values(run.streamStates)) {
    const sDate = toDateOnlyISO(st.completedAt);
    if (sDate) dates.push(sDate);
    for (const t of Object.values(st.tasks)) {
      if (t.completed) {
        const tDate = toDateOnlyISO(t.completedAt);
        if (tDate) dates.push(tDate);
      }
    }
  }
  dates.sort();
  return dates.length > 0 ? dates[dates.length - 1] : today;
}

export function CompanyOverviewGraphSvg({
  companyName,
  trees,
  onSelectRun,
  onStartUpcoming,
}: CompanyOverviewGraphSvgProps) {
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const today = todayISO();

  const { startDate, totalDays } = useMemo(() => {
    const dates: string[] = [today];
    for (const item of trees) {
      const span = getProcessOffsetSpan(item.process);
      for (const r of item.runs) {
        dates.push(addDaysISO(r.launchDate, span.min));
        dates.push(addDaysISO(r.launchDate, span.max));
        const doneIso = getRunCompletedDate(r, today);
        if (doneIso) dates.push(doneIso);
      }
      if (item.nextOpenDate) {
        dates.push(addDaysISO(item.nextOpenDate, Math.min(0, span.min)));
        dates.push(addDaysISO(item.nextOpenDate, Math.max(0, span.max)));
      }
      for (const ots of item.process.oneTimeStreams ?? []) {
        if (ots.startDate) dates.push(ots.startDate);
        if (ots.targetDate) dates.push(ots.targetDate);
        if (ots.completedAt) dates.push(ots.completedAt);
      }
    }
    dates.sort();
    const minD = addDaysISO(dates[0], -1);
    const maxD = addDaysISO(dates[dates.length - 1], 2);
    return {
      startDate: minD,
      totalDays: Math.max(18, diffDays(minD, maxD)),
    };
  }, [trees, today]);

  const pxPerDay = 26;
  const svgWidth = Math.max(880, LEFT_PAD + totalDays * pxPerDay + RIGHT_PAD);
  const svgHeight = Math.max(
    90,
    FIRST_LANE_Y + Math.max(1, trees.length) * LANE_GAP + 14
  );

  const dateToX = (iso: string) =>
    LEFT_PAD + Math.max(0, diffDays(startDate, iso)) * pxPerDay;

  const todayX = dateToX(today);

  const dateTicks = useMemo(() => {
    const ticks: Array<{ iso: string; x: number; label: string }> = [];
    for (let d = 0; d <= totalDays; d += 4) {
      const iso = addDaysISO(startDate, d);
      ticks.push({
        iso,
        x: LEFT_PAD + d * pxPerDay,
        label: formatShortDate(iso),
      });
    }
    return ticks;
  }, [startDate, totalDays]);

  if (trees.length === 0) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
      <div className="mb-2 flex min-h-[28px] flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-600" />
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            {companyName} Main Line ({trees.length} process
            {trees.length === 1 ? "" : "es"})
          </h2>
        </div>

        {/* Live Hover Readout Pill */}
        {hoverInfo ? (
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-0.5 text-xs">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: hoverInfo.color }}
            />
            <strong className="text-slate-900">{hoverInfo.title}</strong>
            <span className="text-slate-500">{hoverInfo.subtitle}</span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 shadow-2xs">
              {hoverInfo.badge}
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">
            Hover any line or node to see progress · Click to open
          </span>
        )}
      </div>

      <div className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-slate-50/70">
        <svg
          width={svgWidth}
          height={svgHeight}
          className="block select-none"
          role="img"
          aria-label="Compact Company Main Line Process Diagram"
        >
          {/* Calendar Grid */}
          {dateTicks.map((tick) => (
            <g key={tick.iso}>
              <line
                x1={tick.x}
                y1={18}
                x2={tick.x}
                y2={svgHeight - 6}
                stroke="#e2e8f0"
                strokeWidth={1}
              />
              <text
                x={tick.x}
                y={13}
                textAnchor="middle"
                fontSize={9}
                fontWeight={600}
                fill="#94a3b8"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* TODAY Line */}
          <line
            x1={todayX}
            y1={16}
            x2={todayX}
            y2={svgHeight - 6}
            stroke="#ea580c"
            strokeWidth={1.4}
            strokeDasharray="3 3"
          />

          {/* LEVEL 0: Clean Company Main Line (no left-hand identifier) */}
          <line
            x1={8}
            y1={COMPANY_Y}
            x2={svgWidth - 8}
            y2={COMPANY_Y}
            stroke="#0f172a"
            strokeWidth={3.5}
            strokeLinecap="round"
            onMouseEnter={() =>
              setHoverInfo({
                title: companyName,
                subtitle: "Company Main Line",
                badge: `${trees.length} Processes`,
                color: "#0f172a",
              })
            }
            onMouseLeave={() => setHoverInfo(null)}
          />

          {/* LEVEL 1: Ultra-Tight Process Lines with Completion Progress Overlay */}
          {trees.map(({ process: proc, runs: procRuns, nextOpenDate }, idx) => {
            const laneY = FIRST_LANE_Y + idx * LANE_GAP;
            const baseColor = LANE_COLORS[idx % LANE_COLORS.length];
            const span = getProcessOffsetSpan(proc);
            const totalTasks = proc.streams.reduce(
              (sum, s) => sum + s.tasks.length,
              0
            );

            return (
              <g key={proc.id}>
                {procRuns.map((run) => {
                  const isCompleted = run.status === "Completed";
                  const isAwaiting = run.status === "Awaiting Approval";
                  const completedIso = getRunCompletedDate(run, today);

                  const runStartIso = addDaysISO(run.launchDate, span.min);
                  const runEndIso = addDaysISO(run.launchDate, span.max);
                  const launchX = dateToX(run.launchDate);

                  const rejoinX =
                    isCompleted && completedIso
                      ? Math.max(LEFT_PAD + 28, dateToX(completedIso))
                      : Math.max(
                          dateToX(runStartIso) + 38,
                          dateToX(runEndIso) + 14
                        );
                  const bodyEndX = isCompleted
                    ? Math.max(LEFT_PAD + 14, rejoinX - 14)
                    : Math.max(dateToX(runStartIso) + 24, dateToX(runEndIso));
                  const bodyStartX = Math.min(
                    bodyEndX - 10,
                    Math.max(LEFT_PAD + 10, dateToX(runStartIso))
                  );
                  const forkX = Math.max(LEFT_PAD, bodyStartX - 14);

                  const stroke = isCompleted
                    ? "#10b981"
                    : isAwaiting
                      ? "#9333ea"
                      : baseColor;

                  const doneTasks = proc.streams.reduce(
                    (sum, s) =>
                      sum +
                      s.tasks.filter(
                        (t) => run.streamStates[s.id]?.tasks[t.id]?.completed
                      ).length,
                    0
                  );
                  const pct =
                    totalTasks > 0
                      ? Math.round((doneTasks / totalTasks) * 100)
                      : isCompleted
                        ? 100
                        : 0;
                  const progressEndX =
                    bodyStartX + ((bodyEndX - bodyStartX) * pct) / 100;

                  const infoPayload: HoverInfo = {
                    title: `${proc.name} (${formatShortDate(run.launchDate)})`,
                    subtitle:
                      isCompleted && completedIso
                        ? `Completed ${formatShortDate(completedIso)} · ${proc.ownerName}`
                        : `${pct}% complete (${doneTasks}/${totalTasks} tasks) · ${proc.ownerName}`,
                    badge: run.status,
                    color: stroke,
                  };

                  return (
                    <g
                      key={run.id}
                      className="cursor-pointer"
                      onClick={() => onSelectRun(run.id)}
                      onMouseEnter={() => setHoverInfo(infoPayload)}
                      onMouseLeave={() => setHoverInfo(null)}
                    >
                      <path
                        d={cubicCurve(forkX, COMPANY_Y, bodyStartX, laneY)}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                      {/* Remaining track background */}
                      <line
                        x1={bodyStartX}
                        y1={laneY}
                        x2={bodyEndX}
                        y2={laneY}
                        stroke={stroke}
                        strokeOpacity={0.3}
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                      {/* Completed progress fill along the line */}
                      {pct > 0 && (
                        <line
                          x1={bodyStartX}
                          y1={laneY}
                          x2={progressEndX}
                          y2={laneY}
                          stroke={isCompleted ? "#10b981" : stroke}
                          strokeWidth={3.2}
                          strokeLinecap="round"
                        />
                      )}
                      <path
                        d={cubicCurve(bodyEndX, laneY, rejoinX, COMPANY_Y)}
                        fill="none"
                        stroke={isCompleted ? "#10b981" : "#cbd5e1"}
                        strokeWidth={isCompleted ? 2 : 1.3}
                        strokeDasharray={isCompleted ? undefined : "3 3"}
                        strokeLinecap="round"
                      />
                      <circle
                        cx={launchX}
                        cy={laneY}
                        r={4.5}
                        fill={stroke}
                        stroke="#ffffff"
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                })}

                {/* One-time Workstreams (plot once between startDate and target/completed date) */}
                {(proc.oneTimeStreams ?? []).map((ots) => {
                  const isDone = ots.status === "Completed";
                  const endIso =
                    isDone && ots.completedAt ? ots.completedAt : ots.targetDate;
                  const x1 = Math.max(LEFT_PAD + 8, dateToX(ots.startDate));
                  const x2 = Math.max(x1 + 24, dateToX(endIso));
                  const otStroke = isDone ? "#10b981" : "#6366f1";
                  const doneCount = ots.tasks.filter((t) => t.completed).length;
                  const info: HoverInfo = {
                    title: `${ots.name} (One-time)`,
                    subtitle: `${proc.name} · ${formatShortDate(ots.startDate)} → ${formatShortDate(endIso)} · ${
                      ots.tasks.length > 0
                        ? `${doneCount}/${ots.tasks.length} tasks`
                        : ots.status
                    }`,
                    badge: isDone ? "Completed" : "One-time",
                    color: otStroke,
                  };
                  return (
                    <g
                      key={ots.id}
                      onMouseEnter={() => setHoverInfo(info)}
                      onMouseLeave={() => setHoverInfo(null)}
                    >
                      <path
                        d={cubicCurve(Math.max(LEFT_PAD, x1 - 12), COMPANY_Y, x1, laneY)}
                        fill="none"
                        stroke={otStroke}
                        strokeWidth={1.8}
                        strokeDasharray={isDone ? undefined : "4 3"}
                      />
                      <line
                        x1={x1}
                        y1={laneY}
                        x2={x2}
                        y2={laneY}
                        stroke={otStroke}
                        strokeWidth={3}
                        strokeDasharray={isDone ? undefined : "4 3"}
                        strokeLinecap="round"
                      />
                      <path
                        d={cubicCurve(x2, laneY, x2 + 12, COMPANY_Y)}
                        fill="none"
                        stroke={isDone ? "#10b981" : "#cbd5e1"}
                        strokeWidth={isDone ? 2 : 1.3}
                        strokeDasharray={isDone ? undefined : "3 3"}
                      />
                      <circle
                        cx={x1}
                        cy={laneY}
                        r={3.5}
                        fill={otStroke}
                        stroke="#ffffff"
                        strokeWidth={1.2}
                      />
                      <circle
                        cx={x2}
                        cy={laneY}
                        r={3.5}
                        fill={isDone ? "#10b981" : "#ffffff"}
                        stroke={otStroke}
                        strokeWidth={1.5}
                      />
                    </g>
                  );
                })}

                {nextOpenDate && (
                  <g
                    className="cursor-pointer"
                    onClick={() => onStartUpcoming(proc, nextOpenDate)}
                    onMouseEnter={() =>
                      setHoverInfo({
                        title: `${proc.name} — Next Open (${formatShortDate(nextOpenDate)})`,
                        subtitle: `0% · Click to start early · ${proc.cadence}`,
                        badge: "Upcoming",
                        color: "#6366f1",
                      })
                    }
                    onMouseLeave={() => setHoverInfo(null)}
                  >
                    {(() => {
                      const nextX = dateToX(nextOpenDate);
                      return (
                        <>
                          <path
                            d={cubicCurve(
                              Math.max(LEFT_PAD, nextX - 18),
                              COMPANY_Y,
                              nextX,
                              laneY
                            )}
                            fill="none"
                            stroke="#a5b4fc"
                            strokeWidth={1.4}
                            strokeDasharray="3 3"
                          />
                          <circle
                            cx={nextX}
                            cy={laneY}
                            r={4.2}
                            fill="#ffffff"
                            stroke="#6366f1"
                            strokeWidth={1.8}
                          />
                        </>
                      );
                    })()}
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
