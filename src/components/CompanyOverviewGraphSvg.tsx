import { useMemo, useState } from "react";
import { Calendar, Layers } from "lucide-react";
import type { ProcessDoc, ProcessRunDoc } from "../types/process";
import { addDaysISO, diffDays, formatShortDate, todayISO } from "../utils/dates";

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

const COMPANY_Y = 74;
const FIRST_LANE_Y = 152;
const LANE_GAP = 66;
const LEFT_PAD = 165;
const RIGHT_PAD = 140;

const LANE_COLORS = ["#0284c7", "#4f46e5", "#0d9488", "#d97706", "#059669"];

function cubicCurve(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(22, (x2 - x1) * 0.5);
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

export function CompanyOverviewGraphSvg({
  companyName,
  trees,
  onSelectRun,
  onStartUpcoming,
}: CompanyOverviewGraphSvgProps) {
  const [compact, setCompact] = useState(false);
  const today = todayISO();

  const { startDate, totalDays } = useMemo(() => {
    const dates: string[] = [today];
    for (const item of trees) {
      const span = getProcessOffsetSpan(item.process);
      for (const r of item.runs) {
        dates.push(addDaysISO(r.launchDate, span.min));
        dates.push(addDaysISO(r.launchDate, span.max));
      }
      if (item.nextOpenDate) {
        dates.push(addDaysISO(item.nextOpenDate, Math.min(0, span.min)));
        dates.push(addDaysISO(item.nextOpenDate, Math.max(0, span.max)));
      }
    }
    dates.sort();
    const minD = addDaysISO(dates[0], -2);
    const maxD = addDaysISO(dates[dates.length - 1], 4);
    return {
      startDate: minD,
      totalDays: Math.max(21, diffDays(minD, maxD)),
    };
  }, [trees, today]);

  const pxPerDay = compact ? 24 : 38;
  const svgWidth = Math.max(880, LEFT_PAD + totalDays * pxPerDay + RIGHT_PAD);
  const svgHeight =
    FIRST_LANE_Y + Math.max(1, trees.length) * LANE_GAP + 28;

  const dateToX = (iso: string) =>
    LEFT_PAD + Math.max(0, diffDays(startDate, iso)) * pxPerDay;

  const todayX = dateToX(today);

  const dateTicks = useMemo(() => {
    const step = compact ? 7 : 3;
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
  }, [startDate, totalDays, compact, pxPerDay]);

  if (trees.length === 0) return null;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Layers className="h-4 w-4 text-sky-600" />
            Company Process Timeline (High-Level Overview)
          </h2>
          <p className="text-xs text-slate-500">
            Active and next scheduled high-level processes branching off{" "}
            <strong>{companyName}</strong>. Click any run to open its detailed
            workstreams.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setCompact(false)}
            className={`rounded-md px-2.5 py-1 ${
              !compact
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Expanded
          </button>
          <button
            type="button"
            onClick={() => setCompact(true)}
            className={`rounded-md px-2.5 py-1 ${
              compact
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-500 hover:text-slate-800"
            }`}
          >
            Compact
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="mb-3 flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-900" /> Company Main
          Line
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-600" /> Active Run
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-purple-600" /> Awaiting
          Approval
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Completed
          &amp; Rejoined
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-indigo-400 bg-white" />{" "}
          Next Scheduled Run
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/70">
        <svg
          width={svgWidth}
          height={svgHeight}
          className="block select-none"
          role="img"
          aria-label="Company High-Level Process Overview Diagram"
        >
          {/* Calendar Grid */}
          {dateTicks.map((tick) => (
            <g key={tick.iso}>
              <line
                x1={tick.x}
                y1={32}
                x2={tick.x}
                y2={svgHeight - 12}
                stroke="#e2e8f0"
                strokeWidth={1}
              />
              <text
                x={tick.x}
                y={22}
                textAnchor="middle"
                fontSize={10}
                fontWeight={600}
                fill="#64748b"
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* Vertical Dashed TODAY Marker */}
          <line
            x1={todayX}
            y1={30}
            x2={todayX}
            y2={svgHeight - 12}
            stroke="#ea580c"
            strokeWidth={1.8}
            strokeDasharray="5 4"
          />
          <rect
            x={todayX - 38}
            y={30}
            width={76}
            height={18}
            rx={9}
            fill="#ea580c"
          />
          <text
            x={todayX}
            y={42}
            textAnchor="middle"
            fontSize={9}
            fontWeight={700}
            fill="#ffffff"
          >
            TODAY · {formatShortDate(today)}
          </text>

          {/* LEVEL 0: Company Main Line */}
          <line
            x1={12}
            y1={COMPANY_Y}
            x2={svgWidth - 18}
            y2={COMPANY_Y}
            stroke="#0f172a"
            strokeWidth={5}
            strokeLinecap="round"
          />
          <rect
            x={10}
            y={COMPANY_Y - 17}
            width={142}
            height={34}
            rx={8}
            fill="#0f172a"
          />
          <text
            x={81}
            y={COMPANY_Y - 2}
            textAnchor="middle"
            fontSize={8.5}
            fontWeight={700}
            fill="#94a3b8"
          >
            COMPANY MAIN LINE
          </text>
          <text
            x={81}
            y={COMPANY_Y + 11}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fill="#ffffff"
          >
            {companyName.slice(0, 20)}
          </text>

          {/* LEVEL 1: High-Level Processes (No underlying task/workstream clutter) */}
          {trees.map(({ process: proc, runs: procRuns, nextOpenDate }, idx) => {
            const laneY = FIRST_LANE_Y + idx * LANE_GAP;
            const baseColor = LANE_COLORS[idx % LANE_COLORS.length];
            const span = getProcessOffsetSpan(proc);

            return (
              <g key={proc.id}>
                {/* Subtle Lane Guide */}
                <line
                  x1={LEFT_PAD - 8}
                  y1={laneY}
                  x2={svgWidth - 20}
                  y2={laneY}
                  stroke="#f1f5f9"
                  strokeWidth={2}
                />

                {/* Left Process Label Pill */}
                <rect
                  x={10}
                  y={laneY - 16}
                  width={142}
                  height={32}
                  rx={8}
                  fill="#ffffff"
                  stroke={baseColor}
                  strokeWidth={1.5}
                />
                <text
                  x={18}
                  y={laneY - 2}
                  fontSize={9.5}
                  fontWeight={700}
                  fill="#0f172a"
                >
                  {proc.name.slice(0, 20)}
                </text>
                <text
                  x={18}
                  y={laneY + 10}
                  fontSize={8.5}
                  fill="#64748b"
                >
                  {proc.cadence.slice(0, 22)}
                </text>

                {/* Active & Completed Process Runs */}
                {procRuns.map((run) => {
                  const runStartIso = addDaysISO(run.launchDate, span.min);
                  const runEndIso = addDaysISO(run.launchDate, span.max);
                  const forkX = Math.max(LEFT_PAD, dateToX(runStartIso) - 22);
                  const bodyStartX = Math.max(forkX + 18, dateToX(runStartIso));
                  const launchX = dateToX(run.launchDate);
                  const bodyEndX = Math.max(
                    bodyStartX + 40,
                    dateToX(runEndIso)
                  );
                  const rejoinX = bodyEndX + 24;

                  const isCompleted = run.status === "Completed";
                  const isAwaiting = run.status === "Awaiting Approval";
                  const stroke = isCompleted
                    ? "#10b981"
                    : isAwaiting
                      ? "#9333ea"
                      : baseColor;

                  const doneStreams = proc.streams.filter(
                    (s) => run.streamStates[s.id]?.status === "Completed"
                  ).length;

                  return (
                    <g
                      key={run.id}
                      className="cursor-pointer"
                      onClick={() => onSelectRun(run.id)}
                    >
                      {/* Fork off Company Main Line */}
                      <path
                        d={cubicCurve(forkX, COMPANY_Y, bodyStartX, laneY)}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={3.5}
                        strokeLinecap="round"
                      />
                      <circle
                        cx={forkX}
                        cy={COMPANY_Y}
                        r={5}
                        fill={stroke}
                        stroke="#ffffff"
                        strokeWidth={1.8}
                      />

                      {/* High-Level Run Span */}
                      <line
                        x1={bodyStartX}
                        y1={laneY}
                        x2={bodyEndX}
                        y2={laneY}
                        stroke={stroke}
                        strokeWidth={4}
                        strokeLinecap="round"
                      />

                      {/* Rejoin back into Company Main Line */}
                      <path
                        d={cubicCurve(bodyEndX, laneY, rejoinX, COMPANY_Y)}
                        fill="none"
                        stroke={isCompleted ? "#10b981" : "#cbd5e1"}
                        strokeWidth={isCompleted ? 3.5 : 2}
                        strokeDasharray={isCompleted ? undefined : "5 4"}
                        strokeLinecap="round"
                      />
                      <circle
                        cx={rejoinX}
                        cy={COMPANY_Y}
                        r={isCompleted ? 6 : 4.5}
                        fill={isCompleted ? "#10b981" : "#ffffff"}
                        stroke={isCompleted ? "#ffffff" : "#94a3b8"}
                        strokeWidth={1.8}
                      />

                      {/* Launch Day Milestone Pill */}
                      <circle
                        cx={launchX}
                        cy={laneY}
                        r={6.5}
                        fill={stroke}
                        stroke="#ffffff"
                        strokeWidth={2}
                      >
                        <title>{`${run.title} · Launch ${formatShortDate(run.launchDate)} · ${doneStreams}/${proc.streams.length} streams complete`}</title>
                      </circle>
                      <rect
                        x={launchX - 48}
                        y={laneY - 26}
                        width={96}
                        height={18}
                        rx={6}
                        fill="#ffffff"
                        stroke={stroke}
                        strokeWidth={1.2}
                      />
                      <text
                        x={launchX}
                        y={laneY - 14}
                        textAnchor="middle"
                        fontSize={9}
                        fontWeight={700}
                        fill="#0f172a"
                      >
                        {formatShortDate(run.launchDate)} · {doneStreams}/
                        {proc.streams.length}
                      </text>
                    </g>
                  );
                })}

                {/* Single Next Open Scheduled Run (Dashed Upcoming Preview) */}
                {nextOpenDate && (
                  <g
                    className="cursor-pointer"
                    onClick={() => onStartUpcoming(proc, nextOpenDate)}
                  >
                    {(() => {
                      const nextX = dateToX(nextOpenDate);
                      return (
                        <>
                          <path
                            d={cubicCurve(
                              Math.max(LEFT_PAD, nextX - 36),
                              COMPANY_Y,
                              nextX,
                              laneY
                            )}
                            fill="none"
                            stroke="#a5b4fc"
                            strokeWidth={2}
                            strokeDasharray="4 4"
                          />
                          <circle
                            cx={nextX}
                            cy={laneY}
                            r={6}
                            fill="#ffffff"
                            stroke="#6366f1"
                            strokeWidth={2.2}
                          >
                            <title>{`Next scheduled ${proc.name} (${formatShortDate(nextOpenDate)}) — Click to start early`}</title>
                          </circle>
                          <rect
                            x={nextX + 10}
                            y={laneY - 10}
                            width={106}
                            height={20}
                            rx={6}
                            fill="#eef2ff"
                            stroke="#818cf8"
                            strokeDasharray="3 2"
                            strokeWidth={1}
                          />
                          <text
                            x={nextX + 63}
                            y={laneY + 3}
                            textAnchor="middle"
                            fontSize={9}
                            fontWeight={700}
                            fill="#4338ca"
                          >
                            Next: {formatShortDate(nextOpenDate)}
                          </text>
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

      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Calendar className="h-3.5 w-3.5 text-sky-600" />
          High-level view — click any run to inspect its parallel workstreams
        </span>
      </div>
    </section>
  );
}
