import { useMemo, useState } from "react";
import { Calendar, CheckCircle2, Layers } from "lucide-react";
import type {
  ProcessDoc,
  ProcessRunDoc,
  StreamColor,
  StreamRunState,
} from "../types/process";
import {
  addDaysISO,
  diffDays,
  formatShortDate,
  toDateOnlyISO,
  todayISO,
} from "../utils/dates";
import { getVisibleTasksForRun } from "../utils/processMerge";
import { resolveTaskInstance } from "../utils/recurrence";

interface ProcessRunGraphSvgProps {
  companyName: string;
  process: ProcessDoc;
  run: ProcessRunDoc;
  runs?: ProcessRunDoc[];
  selectedStreamId: string | null;
  onSelectStream: (streamId: string) => void;
  onToggleTask: (streamId: string, taskId: string) => void;
}

const STREAM_HEX: Record<StreamColor, string> = {
  sky: "#0284c7",
  indigo: "#4f46e5",
  teal: "#0d9488",
  amber: "#d97706",
  emerald: "#059669",
};

const COMPANY_Y = 78;
const PROCESS_Y = 152;
const FIRST_STREAM_Y = 226;
const STREAM_GAP = 62;
const LEFT_PAD = 155;
const RIGHT_PAD = 175;

function cubicCurve(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  const dx = Math.max(24, (x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export function ProcessRunGraphSvg({
  companyName,
  process,
  run,
  runs,
  selectedStreamId,
  onSelectStream,
  onToggleTask,
}: ProcessRunGraphSvgProps) {
  const allRuns = runs ?? [run];
  const [compact, setCompact] = useState(false);

  const todayIso = todayISO();

  const getStreamCompletedDate = (state: StreamRunState): string | null => {
    const direct = toDateOnlyISO(state.completedAt);
    if (direct) return direct;
    const taskDates = Object.values(state.tasks)
      .filter((t) => t.completed)
      .map((t) => toDateOnlyISO(t.completedAt))
      .filter((d): d is string => Boolean(d))
      .sort();
    if (taskDates.length > 0) return taskDates[taskDates.length - 1];
    return state.status === "Completed" ? todayIso : null;
  };

  const { minOffset, maxOffset } = useMemo(() => {
    const offsets: number[] = [0, diffDays(run.launchDate, todayIso)];
    for (const s of process.streams) {
      offsets.push(s.dayOffset);
      for (const t of s.tasks) {
        offsets.push(t.dayOffset);
      }
      const st = run.streamStates[s.id];
      if (st) {
        const sDone = toDateOnlyISO(st.completedAt);
        if (sDone) offsets.push(diffDays(run.launchDate, sDone));
        for (const ts of Object.values(st.tasks)) {
          if (ts.completed) {
            const tDone = toDateOnlyISO(ts.completedAt);
            if (tDone) offsets.push(diffDays(run.launchDate, tDone));
          }
        }
      }
    }
    const rDone = toDateOnlyISO(run.completedAt);
    if (rDone) offsets.push(diffDays(run.launchDate, rDone));

    const min = Math.min(...offsets) - 1;
    const max = Math.max(...offsets) + 2;
    return { minOffset: min, maxOffset: max };
  }, [process.streams, run.launchDate, run.streamStates, run.completedAt, todayIso]);

  const totalDays = Math.max(10, maxOffset - minOffset);
  const pxPerDay = compact ? 38 : 62;
  const svgWidth = Math.max(880, LEFT_PAD + totalDays * pxPerDay + RIGHT_PAD);
  const svgHeight =
    FIRST_STREAM_Y + Math.max(1, process.streams.length) * STREAM_GAP + 28;

  const offsetToX = (dayOffset: number) =>
    LEFT_PAD + (dayOffset - minOffset) * pxPerDay;

  const dateTicks = useMemo(() => {
    const ticks: Array<{ offset: number; x: number; label: string; iso: string }> =
      [];
    for (let o = minOffset; o <= maxOffset; o++) {
      const iso = addDaysISO(run.launchDate, o);
      ticks.push({
        offset: o,
        x: offsetToX(o),
        label: formatShortDate(iso),
        iso,
      });
    }
    return ticks;
  }, [minOffset, maxOffset, run.launchDate, pxPerDay]);

  const runCompleted = run.status === "Completed";
  const runCompletedDate = useMemo(() => {
    if (!runCompleted) return null;
    const direct = toDateOnlyISO(run.completedAt);
    if (direct) return direct;
    const streamDates = process.streams
      .map((s) => {
        const st = run.streamStates[s.id];
        return st ? getStreamCompletedDate(st) : null;
      })
      .filter((d): d is string => Boolean(d))
      .sort();
    return streamDates.length > 0
      ? streamDates[streamDates.length - 1]
      : todayIso;
  }, [runCompleted, run.completedAt, run.streamStates, process.streams, todayIso]);

  const runStartOffset = useMemo(() => {
    const all = process.streams.flatMap((s) => {
      const st = run.streamStates[s.id];
      const completedOffsets: number[] = [];
      if (st) {
        const sDone = toDateOnlyISO(st.completedAt);
        if (sDone) completedOffsets.push(diffDays(run.launchDate, sDone));
        for (const ts of Object.values(st.tasks)) {
          if (ts.completed) {
            const tDone = toDateOnlyISO(ts.completedAt);
            if (tDone) completedOffsets.push(diffDays(run.launchDate, tDone));
          }
        }
      }
      return [s.dayOffset, ...s.tasks.map((t) => t.dayOffset), ...completedOffsets];
    });
    return all.length ? Math.min(...all) : 0;
  }, [process.streams, run.launchDate, run.streamStates]);

  const runEndOffset = useMemo(() => {
    const all = process.streams.flatMap((s) => {
      const st = run.streamStates[s.id];
      const completedOffsets: number[] = [];
      if (st) {
        const sDone = toDateOnlyISO(st.completedAt);
        if (sDone) completedOffsets.push(diffDays(run.launchDate, sDone));
        for (const ts of Object.values(st.tasks)) {
          if (ts.completed) {
            const tDone = toDateOnlyISO(ts.completedAt);
            if (tDone) completedOffsets.push(diffDays(run.launchDate, tDone));
          }
        }
      }
      return [s.dayOffset, ...s.tasks.map((t) => t.dayOffset), ...completedOffsets];
    });
    return all.length ? Math.max(...all) : 0;
  }, [process.streams, run.launchDate, run.streamStates]);

  const runForkX = offsetToX(runStartOffset) - pxPerDay * 0.65;
  const runBodyStartX = offsetToX(runStartOffset);
  const runRejoinX =
    runCompleted && runCompletedDate
      ? Math.max(
          runBodyStartX + pxPerDay * 0.8,
          offsetToX(diffDays(run.launchDate, runCompletedDate))
        )
      : offsetToX(runEndOffset) + pxPerDay * 1.2;
  const runBodyEndX =
    runCompleted && runCompletedDate
      ? Math.max(runBodyStartX + 20, runRejoinX - pxPerDay * 0.55)
      : offsetToX(runEndOffset) + pxPerDay * 0.45;

  const launchX = offsetToX(0);
  const todayTick = dateTicks.find((t) => t.iso === todayIso);

  const runColor = runCompleted
    ? "#10b981"
    : run.status === "Awaiting Approval"
      ? "#9333ea"
      : "#0284c7";

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Layers className="h-4 w-4 text-sky-600" />
            Process Flow Graph (Company → Run → Parallel Workstreams)
          </h3>
          <p className="text-xs text-slate-500">
            Workstreams fork off the Process Run line and rejoin in Emerald
            Green as tasks complete &amp; pass Approval; when all streams
            rejoin, the Run rejoins the Company Main Line.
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
          <span className="h-2.5 w-2.5 rounded-full bg-sky-600" /> Active Process
          / Stream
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
          <span className="h-2.5 w-2.5 rounded-full border-2 border-slate-400 bg-white" />{" "}
          Pending Task (click node to toggle)
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/70">
        <svg
          width={svgWidth}
          height={svgHeight}
          className="block select-none"
          role="img"
          aria-label="Multi-level Company Process Run Graph"
        >
          {/* Calendar Date Grid */}
          {dateTicks.map((tick) => (
            <g key={tick.offset}>
              <line
                x1={tick.x}
                y1={36}
                x2={tick.x}
                y2={svgHeight - 12}
                stroke={tick.offset === 0 ? "#bae6fd" : "#e2e8f0"}
                strokeWidth={tick.offset === 0 ? 1.5 : 1}
              />
              <text
                x={tick.x}
                y={22}
                textAnchor="middle"
                fontSize={10}
                fontWeight={tick.offset === 0 ? 700 : 600}
                fill={tick.offset === 0 ? "#0369a1" : "#64748b"}
              >
                {tick.label}
              </text>
              <text
                x={tick.x}
                y={34}
                textAnchor="middle"
                fontSize={9}
                fontWeight={600}
                fill={tick.offset === 0 ? "#0284c7" : "#94a3b8"}
              >
                {tick.offset === 0
                  ? "T0"
                  : tick.offset > 0
                    ? `T+${tick.offset}`
                    : `T${tick.offset}`}
              </text>
            </g>
          ))}

          {/* Launch Day Vertical Marker */}
          <line
            x1={launchX}
            y1={38}
            x2={launchX}
            y2={svgHeight - 12}
            stroke="#0284c7"
            strokeWidth={1.5}
            strokeDasharray="5 4"
          />

          {/* Today Marker (if in range) */}
          {todayTick && (
            <line
              x1={todayTick.x}
              y1={38}
              x2={todayTick.x}
              y2={svgHeight - 12}
              stroke="#ea580c"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
          )}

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
            width={130}
            height={34}
            rx={8}
            fill="#0f172a"
          />
          <text
            x={75}
            y={COMPANY_Y - 2}
            textAnchor="middle"
            fontSize={8.5}
            fontWeight={700}
            fill="#94a3b8"
          >
            COMPANY MAIN LINE
          </text>
          <text
            x={75}
            y={COMPANY_Y + 11}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            fill="#ffffff"
          >
            {companyName.slice(0, 18)}
          </text>

          {/* LEVEL 1: Process Run Line (Forks off Company Main Line) */}
          <path
            d={cubicCurve(runForkX, COMPANY_Y, runBodyStartX, PROCESS_Y)}
            fill="none"
            stroke={runColor}
            strokeWidth={4}
            strokeLinecap="round"
          />
          <line
            x1={runBodyStartX}
            y1={PROCESS_Y}
            x2={runBodyEndX}
            y2={PROCESS_Y}
            stroke={runColor}
            strokeWidth={4}
            strokeLinecap="round"
          />
          {/* Fork Node on Company Main Line */}
          <circle
            cx={runForkX}
            cy={COMPANY_Y}
            r={6}
            fill={runColor}
            stroke="#ffffff"
            strokeWidth={2}
          />
          {/* Rejoin Curve back into Company Main Line (solid if Completed, faint guide if in progress) */}
          <path
            d={cubicCurve(runBodyEndX, PROCESS_Y, runRejoinX, COMPANY_Y)}
            fill="none"
            stroke={runCompleted ? "#10b981" : "#cbd5e1"}
            strokeWidth={runCompleted ? 4 : 2.5}
            strokeDasharray={runCompleted ? undefined : "6 5"}
            strokeLinecap="round"
          />
          <circle
            cx={runRejoinX}
            cy={COMPANY_Y}
            r={runCompleted ? 7 : 5}
            fill={runCompleted ? "#10b981" : "#ffffff"}
            stroke={runCompleted ? "#ffffff" : "#94a3b8"}
            strokeWidth={2}
          >
            <title>
              {runCompleted && runCompletedDate
                ? `${run.title} completed on ${formatShortDate(runCompletedDate)} and rejoined ${companyName}`
                : "Target rejoin into Company Main Line once all streams complete"}
            </title>
          </circle>

          {/* Process Run Label Pill */}
          <rect
            x={10}
            y={PROCESS_Y - 16}
            width={130}
            height={32}
            rx={8}
            fill="#ffffff"
            stroke={runColor}
            strokeWidth={1.8}
          />
          <text
            x={75}
            y={PROCESS_Y - 2}
            textAnchor="middle"
            fontSize={8.5}
            fontWeight={700}
            fill={runColor}
          >
            PROCESS RUN
          </text>
          <text
            x={75}
            y={PROCESS_Y + 10}
            textAnchor="middle"
            fontSize={9.5}
            fontWeight={700}
            fill="#0f172a"
          >
            {run.title.slice(0, 18)}
          </text>

          {/* LEVEL 2: Parallel Workstreams */}
          {process.streams.map((stream, sIdx) => {
            const laneY = FIRST_STREAM_Y + sIdx * STREAM_GAP;
            const state: StreamRunState = run.streamStates[stream.id] ?? {
              status: stream.dependsOnStreamId ? "Pending" : "In Progress",
              tasks: {},
            };
            const isCompleted = state.status === "Completed";
            const isAwaiting = state.status === "Awaiting Approval";
            const isPending = state.status === "Pending";
            const isSelected = stream.id === selectedStreamId;

            const stroke = isCompleted
              ? "#10b981"
              : isAwaiting
                ? "#9333ea"
                : isPending
                  ? "#94a3b8"
                  : STREAM_HEX[stream.color];

            // Compute actual vs scheduled offsets for tasks and rejoin
            const prereq = stream.dependsOnStreamId
              ? process.streams.find((p) => p.id === stream.dependsOnStreamId)
              : null;
            const streamCompletedDate = isCompleted
              ? getStreamCompletedDate(state)
              : null;
            const completedOffset = streamCompletedDate
              ? diffDays(run.launchDate, streamCompletedDate)
              : null;

            const runVisibleTasks = getVisibleTasksForRun(
              stream,
              run.launchDate
            ).filter(
              (t) =>
                resolveTaskInstance({
                  process,
                  stream,
                  task: t,
                  run,
                  runs: allRuns,
                }).visible
            );
            const taskDisplayPoints = runVisibleTasks.map((task) => {
              const tState = state.tasks[task.id];
              const done = Boolean(tState?.completed);
              const inst = resolveTaskInstance({
                process,
                stream,
                task,
                run,
                runs: allRuns,
              });
              const doneDate = done
                ? toDateOnlyISO(tState?.completedAt) ??
                  streamCompletedDate ??
                  todayIso
                : null;
              const effectiveOffset = doneDate
                ? diffDays(run.launchDate, doneDate)
                : diffDays(run.launchDate, inst.dueDate);
              return { task, done, doneDate, effectiveOffset };
            });

            const effectiveOffsets = taskDisplayPoints.map(
              (p) => p.effectiveOffset
            );
            const earliestOffset = effectiveOffsets.length
              ? Math.min(
                  ...effectiveOffsets,
                  ...(completedOffset !== null ? [completedOffset] : [])
                )
              : completedOffset !== null
                ? Math.min(stream.dayOffset, completedOffset)
                : stream.dayOffset;
            const latestOffset = effectiveOffsets.length
              ? Math.max(
                  ...effectiveOffsets,
                  ...(completedOffset !== null
                    ? [completedOffset]
                    : [stream.dayOffset])
                )
              : completedOffset !== null
                ? completedOffset
                : stream.dayOffset;

            const startOffset = prereq
              ? Math.min(prereq.dayOffset, earliestOffset)
              : earliestOffset;

            // Rejoin lands on the EXACT completion date when completed
            const rejoinToX =
              isCompleted && completedOffset !== null
                ? offsetToX(completedOffset)
                : Math.min(
                    runBodyEndX,
                    offsetToX(latestOffset) + Math.max(28, pxPerDay * 0.55)
                  );

            const minCurveDx = Math.min(28, pxPerDay * 0.48);
            const rawForkX = Math.max(
              runBodyStartX,
              offsetToX(startOffset) - 24
            );
            const forkFromX =
              isCompleted && rawForkX > rejoinToX - minCurveDx - 20
                ? Math.max(runBodyStartX, rejoinToX - minCurveDx - 36)
                : rawForkX;
            const streamStartX = Math.min(
              rejoinToX - minCurveDx,
              Math.max(forkFromX + 16, offsetToX(earliestOffset))
            );
            const streamEndX = isCompleted
              ? Math.max(streamStartX, rejoinToX - minCurveDx)
              : Math.max(streamStartX + 36, offsetToX(latestOffset));

            return (
              <g
                key={stream.id}
                className="cursor-pointer"
                onClick={() => onSelectStream(stream.id)}
              >
                {/* Left Lane Label */}
                <rect
                  x={10}
                  y={laneY - 15}
                  width={130}
                  height={30}
                  rx={7}
                  fill={isSelected ? "#0f172a" : "#ffffff"}
                  stroke={
                    stream.improvementFlag ||
                    stream.tasks.some((t) => t.improvementFlag)
                      ? "#f59e0b"
                      : stroke
                  }
                  strokeWidth={isSelected ? 2 : 1.2}
                />
                {(stream.improvementFlag ||
                  stream.tasks.some((t) => t.improvementFlag)) && (
                  <circle cx={133} cy={laneY - 9} r={4.5} fill="#f59e0b">
                    <title>
                      {stream.improvementFlag?.note ||
                        stream.tasks.find((t) => t.improvementFlag)
                          ?.improvementFlag?.note ||
                        "Flagged for improvement"}
                    </title>
                  </circle>
                )}
                <text
                  x={18}
                  y={laneY - 2}
                  fontSize={9.5}
                  fontWeight={700}
                  fill={isSelected ? "#ffffff" : "#0f172a"}
                >
                  {stream.name.slice(0, 19)}
                </text>
                <text
                  x={18}
                  y={laneY + 10}
                  fontSize={8.5}
                  fill={isSelected ? "#cbd5e1" : "#64748b"}
                >
                  {`${stream.ownerName || "Team"}${stream.tool ? ` · ${stream.tool}` : ""}`.slice(
                    0,
                    22
                  )}
                </text>

                {/* Fork Curve from Process Run Line down to Stream Lane */}
                <path
                  d={cubicCurve(forkFromX, PROCESS_Y, streamStartX, laneY)}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isSelected ? 3.5 : 2.5}
                  strokeDasharray={isPending ? "5 4" : undefined}
                  strokeLinecap="round"
                />
                <circle cx={forkFromX} cy={PROCESS_Y} r={4} fill={stroke} />

                {/* Stream Horizontal Span */}
                <line
                  x1={streamStartX}
                  y1={laneY}
                  x2={streamEndX}
                  y2={laneY}
                  stroke={stroke}
                  strokeWidth={isSelected ? 4 : 3}
                  strokeDasharray={isPending ? "5 4" : undefined}
                  strokeLinecap="round"
                />

                {/* Rejoin Curve back UP into Process Run Line */}
                <path
                  d={
                    isAwaiting
                      ? cubicCurve(
                          streamEndX,
                          laneY,
                          rejoinToX,
                          PROCESS_Y + 16
                        )
                      : cubicCurve(streamEndX, laneY, rejoinToX, PROCESS_Y)
                  }
                  fill="none"
                  stroke={
                    isCompleted
                      ? "#10b981"
                      : isAwaiting
                        ? "#9333ea"
                        : "#cbd5e1"
                  }
                  strokeWidth={isCompleted ? 3.5 : isAwaiting ? 3 : 1.8}
                  strokeDasharray={isCompleted ? undefined : "5 4"}
                  strokeLinecap="round"
                />
                {isCompleted && (
                  <circle
                    cx={rejoinToX}
                    cy={PROCESS_Y}
                    r={5.5}
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth={2}
                  >
                    <title>
                      {streamCompletedDate
                        ? `${stream.name} completed on ${formatShortDate(streamCompletedDate)} and rejoined ${run.title}`
                        : `${stream.name} completed and rejoined ${run.title}`}
                    </title>
                  </circle>
                )}

                {/* Individual Task Nodes along the Stream */}
                {taskDisplayPoints.map((pt, tIdx) => {
                  const { task, done, doneDate, effectiveOffset } = pt;
                  const dueDate = addDaysISO(run.launchDate, task.dayOffset);
                  // Slight horizontal nudge if two tasks fall on the same effective date
                  const sameDayIndex = taskDisplayPoints
                    .slice(0, tIdx)
                    .filter((prev) => prev.effectiveOffset === effectiveOffset)
                    .length;
                  const tx = offsetToX(effectiveOffset) + sameDayIndex * 14;
                  return (
                    <g
                      key={task.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectStream(stream.id);
                        if (!isPending) onToggleTask(stream.id, task.id);
                      }}
                    >
                      <circle
                        cx={tx}
                        cy={laneY}
                        r={done ? 6.5 : 5.5}
                        fill={done ? "#10b981" : "#ffffff"}
                        stroke={done ? "#ffffff" : stroke}
                        strokeWidth={2.2}
                      >
                        <title>
                          {done && doneDate
                            ? `${task.title} (Completed ${formatShortDate(doneDate)} · Due ${formatShortDate(dueDate)})`
                            : `${task.title} (Pending · Due ${formatShortDate(dueDate)})`}
                        </title>
                      </circle>
                    </g>
                  );
                })}

                {/* Status pill at right end of stream */}
                <text
                  x={rejoinToX + 8}
                  y={laneY + 4}
                  fontSize={9.5}
                  fontWeight={700}
                  fill={stroke}
                >
                  {isCompleted
                    ? streamCompletedDate
                      ? `✓ Rejoined ${formatShortDate(streamCompletedDate)}`
                      : "✓ Rejoined"
                    : isAwaiting
                      ? "⏳ Approval"
                      : isPending
                        ? "Waiting"
                        : runVisibleTasks.length === 0
                          ? "In Progress"
                          : `${runVisibleTasks.filter((t) => state.tasks[t.id]?.completed).length}/${runVisibleTasks.length}`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Bottom Summary Strip */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Calendar className="h-3.5 w-3.5 text-sky-600" />
          Launch Day (T0): <strong>{formatShortDate(run.launchDate)}</strong>
        </span>
        <span className="inline-flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          {
            process.streams.filter(
              (s) => run.streamStates[s.id]?.status === "Completed"
            ).length
          }{" "}
          of {process.streams.length} workstreams rejoined into {run.title}
        </span>
      </div>
    </div>
  );
}
