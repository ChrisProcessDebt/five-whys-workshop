import { useMemo, useState } from "react";
import { Layers } from "lucide-react";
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

interface HoverInfo {
  title: string;
  subtitle: string;
  badge: string;
  color: string;
}

const COMPANY_Y = 58;
const FIRST_LANE_Y = 104;
const LANE_GAP = 26; // Dense & scalable for dozens/hundreds of processes
const LEFT_PAD = 42;
const RIGHT_PAD = 48;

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
  const dx = Math.max(16, (x2 - x1) * 0.5);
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
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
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

  const pxPerDay = 30;
  const svgWidth = Math.max(880, LEFT_PAD + totalDays * pxPerDay + RIGHT_PAD);
  const svgHeight = Math.max(
    140,
    FIRST_LANE_Y + Math.max(1, trees.length) * LANE_GAP + 18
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
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-2.5 flex min-h-[38px] flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-600" />
          <h2 className="text-sm font-bold text-slate-900">
            {companyName} Main Line ({trees.length} process
            {trees.length === 1 ? "" : "es"})
          </h2>
        </div>

        {/* Live Hover Readout Bar (Zero Clutter on the Graph Lines) */}
        {hoverInfo ? (
          <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs">
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: hoverInfo.color }}
            />
            <strong className="text-slate-900">{hoverInfo.title}</strong>
            <span className="text-slate-500">{hoverInfo.subtitle}</span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 shadow-2xs">
              {hoverInfo.badge}
            </span>
          </div>
        ) : (
          <span className="text-xs text-slate-400">
            Hover any line or node to inspect · Click a node to open or start
            early
          </span>
        )}
      </div>

      <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-slate-50/70">
        <svg
          width={svgWidth}
          height={svgHeight}
          className="block select-none"
          role="img"
          aria-label="Scalable Company Main Line Process Diagram"
        >
          {/* Calendar Grid */}
          {dateTicks.map((tick) => (
            <g key={tick.iso}>
              <line
                x1={tick.x}
                y1={24}
                x2={tick.x}
                y2={svgHeight - 8}
                stroke="#e2e8f0"
                strokeWidth={1}
              />
              <text
                x={tick.x}
                y={16}
                textAnchor="middle"
                fontSize={9.5}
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
            y1={22}
            x2={todayX}
            y2={svgHeight - 8}
            stroke="#ea580c"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />

          {/* LEVEL 0: Clean Company Main Line */}
          <line
            x1={16}
            y1={COMPANY_Y}
            x2={svgWidth - 16}
            y2={COMPANY_Y}
            stroke="#0f172a"
            strokeWidth={4}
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
          <circle cx={18} cy={COMPANY_Y} r={5} fill="#0f172a" />

          {/* LEVEL 1: Compact Process Lines + Interactive Hover Nodes */}
          {trees.map(({ process: proc, runs: procRuns, nextOpenDate }, idx) => {
            const laneY = FIRST_LANE_Y + idx * LANE_GAP;
            const baseColor = LANE_COLORS[idx % LANE_COLORS.length];
            const span = getProcessOffsetSpan(proc);

            return (
              <g key={proc.id}>
                {/* Minimal left dot indicator (hover reveals process name) */}
                <circle
                  cx={18}
                  cy={laneY}
                  r={4}
                  fill={baseColor}
                  className="cursor-pointer"
                  onMouseEnter={() =>
                    setHoverInfo({
                      title: proc.name,
                      subtitle: `Owner: ${proc.ownerName} · ${proc.cadence}`,
                      badge: `${procRuns.length} live`,
                      color: baseColor,
                    })
                  }
                  onMouseLeave={() => setHoverInfo(null)}
                />

                {/* Active & Completed Process Runs */}
                {procRuns.map((run) => {
                  const runStartIso = addDaysISO(run.launchDate, span.min);
                  const runEndIso = addDaysISO(run.launchDate, span.max);
                  const forkX = Math.max(LEFT_PAD, dateToX(runStartIso) - 18);
                  const bodyStartX = Math.max(forkX + 14, dateToX(runStartIso));
                  const launchX = dateToX(run.launchDate);
                  const bodyEndX = Math.max(
                    bodyStartX + 28,
                    dateToX(runEndIso)
                  );
                  const rejoinX = bodyEndX + 18;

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

                  const infoPayload: HoverInfo = {
                    title: `${proc.name} (${formatShortDate(run.launchDate)})`,
                    subtitle: `${doneStreams}/${proc.streams.length} streams · Owner: ${proc.ownerName}`,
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
                        strokeWidth={2.5}
                        strokeLinecap="round"
                      />
                      <line
                        x1={bodyStartX}
                        y1={laneY}
                        x2={bodyEndX}
                        y2={laneY}
                        stroke={stroke}
                        strokeWidth={3}
                        strokeLinecap="round"
                      />
                      <path
                        d={cubicCurve(bodyEndX, laneY, rejoinX, COMPANY_Y)}
                        fill="none"
                        stroke={isCompleted ? "#10b981" : "#cbd5e1"}
                        strokeWidth={isCompleted ? 2.5 : 1.5}
                        strokeDasharray={isCompleted ? undefined : "4 3"}
                        strokeLinecap="round"
                      />
                      <circle
                        cx={launchX}
                        cy={laneY}
                        r={5.5}
                        fill={stroke}
                        stroke="#ffffff"
                        strokeWidth={1.8}
                      />
                      {isCompleted && (
                        <circle
                          cx={rejoinX}
                          cy={COMPANY_Y}
                          r={4.5}
                          fill="#10b981"
                          stroke="#ffffff"
                          strokeWidth={1.5}
                        />
                      )}
                    </g>
                  );
                })}

                {/* Single Next Open Scheduled Node (Hover to inspect, click to start early) */}
                {nextOpenDate && (
                  <g
                    className="cursor-pointer"
                    onClick={() => onStartUpcoming(proc, nextOpenDate)}
                    onMouseEnter={() =>
                      setHoverInfo({
                        title: `${proc.name} — Next Open (${formatShortDate(nextOpenDate)})`,
                        subtitle: `Click node to start early · ${proc.cadence}`,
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
                              Math.max(LEFT_PAD, nextX - 24),
                              COMPANY_Y,
                              nextX,
                              laneY
                            )}
                            fill="none"
                            stroke="#a5b4fc"
                            strokeWidth={1.6}
                            strokeDasharray="3 3"
                          />
                          <circle
                            cx={nextX}
                            cy={laneY}
                            r={5}
                            fill="#ffffff"
                            stroke="#6366f1"
                            strokeWidth={2}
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
