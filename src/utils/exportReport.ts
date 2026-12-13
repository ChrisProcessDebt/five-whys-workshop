import type { ParticipantDoc, TrackDoc, WorkspaceDoc } from "../types/v5";

function triggerDownload(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function exportExecutiveMarkdown(
  workspace: WorkspaceDoc,
  participants: ParticipantDoc[],
  tracks: TrackDoc[]
): void {
  const sorted = [...tracks].sort(
    (a, b) =>
      b.bordaScore - a.bordaScore || b.firstPlaceVotes - a.firstPlaceVotes
  );
  const adopted = sorted.filter((t) => t.status === "Adopted");
  const ruledOut = sorted.filter((t) => t.status === "Ruled Out");

  const lines: string[] = [
    `# Executive Process Resolution Summary`,
    ``,
    `- **Room Code:** ${workspace.roomCode}`,
    `- **Calendar Date (Today):** ${workspace.simulatedToday}`,
    `- **Core Business Problem:** ${workspace.coreProblem.title || "Not selected"}`,
    `- **Status:** ${workspace.coreProblem.status}`,
    `- **Timeline Window:** ${workspace.coreProblem.startDate} to ${workspace.coreProblem.targetDate}`,
    `- **Team Members (${participants.length}):** ${participants.map((p) => `${p.displayName} (${p.role})`).join(", ")}`,
    ``,
    `## Problem Summary`,
    workspace.coreProblem.summary || "_No summary recorded._",
    ``,
    `## 5 Whys Root Cause Chain`,
    ...(workspace.whyChain.length > 0
      ? workspace.whyChain.map(
          (w) =>
            `${w.depth}. **${w.question}**\n   - *Theme:* ${w.themeSummary}`
        )
      : ["_No Why Chain entries recorded._"]),
    ``,
    `## Prioritized Work Tracks (Borda Stack Ranking)`,
    `| Rank | Theme | Work Track | Borda Score | 1st Votes | Status | Approval | Owner | Target Date | Drift |`,
    `|------|-------|------------|-------------|-----------|--------|----------|-------|-------------|-------|`,
    ...sorted.map(
      (t, i) =>
        `| #${i + 1} | ${t.theme} | ${t.title} | ${t.bordaScore} | ${t.firstPlaceVotes} | ${t.status} | ${t.requiresApproval ? "Required" : "Autonomous"} | ${t.ownerName ?? "Unassigned"} | ${t.targetDate || "-"} | ${t.driftScore} |`
    ),
    ``,
    `## Adopted into Process (${adopted.length})`,
    ...(adopted.length > 0
      ? adopted.map(
          (t) =>
            `- **${t.title}** (${t.theme}) — Owner: ${t.ownerName}, Outcome: ${t.measurableOutcome || t.expectedImpact}`
        )
      : ["_None adopted yet._"]),
    ``,
    `## Ruled Out & Lessons Learned (${ruledOut.length})`,
    ...(ruledOut.length > 0
      ? ruledOut.map(
          (t) =>
            `- **${t.title}** (${t.theme}) — *Lesson Learned:* ${t.lessonLearnedNote ?? "Not documented"}`
        )
      : ["_None ruled out._"]),
    ``,
  ];

  triggerDownload(
    `five-whys-summary-${workspace.roomCode}-${workspace.simulatedToday}.md`,
    lines.join("\n"),
    "text/markdown;charset=utf-8"
  );
}

function escapeCsv(val: string | number | null | undefined): string {
  const str = String(val ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportExecutiveCsv(
  workspace: WorkspaceDoc,
  tracks: TrackDoc[]
): void {
  const sorted = [...tracks].sort(
    (a, b) =>
      b.bordaScore - a.bordaScore || b.firstPlaceVotes - a.firstPlaceVotes
  );

  const headers = [
    "Rank",
    "Theme",
    "Work Track",
    "Status",
    "Borda Score",
    "First Place Votes",
    "Owner",
    "Start Date",
    "Target Date",
    "Drift Score",
    "Measurable Outcome",
    "Lesson Learned",
    "Check-In Count",
  ];

  const rows = sorted.map((t, i) =>
    [
      i + 1,
      t.theme,
      t.title,
      t.status,
      t.bordaScore,
      t.firstPlaceVotes,
      t.ownerName ?? "Unassigned",
      t.startDate,
      t.targetDate,
      t.driftScore,
      t.measurableOutcome,
      t.lessonLearnedNote ?? "",
      t.checkIns.length,
    ]
      .map(escapeCsv)
      .join(",")
  );

  triggerDownload(
    `five-whys-tracks-${workspace.roomCode}-${workspace.simulatedToday}.csv`,
    [headers.join(","), ...rows].join("\n"),
    "text/csv;charset=utf-8"
  );
}
