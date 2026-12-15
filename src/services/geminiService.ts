import { GoogleGenAI, Type } from "@google/genai";
import type {
  CoreProblem,
  PrimaryTheme,
  RawSubmission,
  WhyChainEntry,
} from "../types/v5";
import { generateId } from "../utils/dates";

const MODEL_NAME = "gemini-2.5-flash";
const RUNTIME_KEY_STORAGE = "five_whys_gemini_api_key";

export function getGeminiApiKey(): string {
  const envKey = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim();
  if (envKey) return envKey;
  if (typeof window !== "undefined") {
    return window.localStorage.getItem(RUNTIME_KEY_STORAGE)?.trim() ?? "";
  }
  return "";
}

export function setRuntimeGeminiApiKey(key: string): void {
  if (typeof window !== "undefined") {
    const trimmed = key.trim();
    if (trimmed) {
      window.localStorage.setItem(RUNTIME_KEY_STORAGE, trimmed);
    } else {
      window.localStorage.removeItem(RUNTIME_KEY_STORAGE);
    }
  }
}

function getClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

export interface ClusteredProblemResult {
  problems: Array<{
    id: string;
    title: string;
    summary: string;
    sourceCount: number;
  }>;
}

export async function clusterProblems(
  rawProblems: RawSubmission[]
): Promise<ClusteredProblemResult> {
  const ai = getClient();
  if (ai && rawProblems.length > 0) {
    try {
      const prompt = `You are a neutral business process facilitator ("It's not your people, it's your process").
Cluster these team problem submissions into 2 to 5 distinct, executive-ready business problem cards. Never blame individuals.
Submissions:
${rawProblems.map((p, i) => `${i + 1}. ${p.text}`).join("\n")}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              problems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    title: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    sourceCount: { type: Type.NUMBER },
                  },
                  required: ["id", "title", "summary", "sourceCount"],
                },
              },
            },
            required: ["problems"],
          },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text) as ClusteredProblemResult;
        if (Array.isArray(parsed.problems) && parsed.problems.length > 0) {
          return {
            problems: parsed.problems.map((p, idx) => ({
              id: p.id || generateId(`prob_${idx}`),
              title: p.title,
              summary: p.summary,
              sourceCount: Math.max(1, Math.round(p.sourceCount || 1)),
            })),
          };
        }
      }
    } catch (err) {
      console.warn("Gemini clusterProblems fallback triggered:", err);
    }
  }

  // Clean local fallback when API key is not configured
  const grouped = new Map<string, RawSubmission[]>();
  for (const item of rawProblems) {
    const key = item.text.trim().slice(0, 32).toLowerCase() || "issue";
    const list = grouped.get(key) ?? [];
    list.push(item);
    grouped.set(key, list);
  }

  const problems = Array.from(grouped.values()).map((items, idx) => ({
    id: generateId(`prob_${idx + 1}`),
    title:
      items[0].text.length > 72
        ? `${items[0].text.slice(0, 69)}...`
        : items[0].text,
    summary: items.map((i) => i.text).join(" "),
    sourceCount: items.length,
  }));

  return { problems };
}

export interface FollowUpWhyResult {
  themeSummary: string;
  candidateQuestions: [string, string, string];
}

export async function generateFollowUpWhys(
  coreProblem: CoreProblem,
  whyChain: WhyChainEntry[],
  currentQuestion: string,
  responses: RawSubmission[]
): Promise<FollowUpWhyResult> {
  const cleanedResponses = responses
    .map((r) => r.text.trim())
    .filter((t) => t.length > 0);
  const ai = getClient();
  if (ai && cleanedResponses.length > 0) {
    try {
      const priorChainText =
        whyChain
          .map(
            (w) =>
              `Why #${w.depth}: ${w.question}\n  - Team Answers: ${w.responses.map((r) => `"${r.text}"`).join("; ") || "(none)"}\n  - Theme: ${w.themeSummary}`
          )
          .join("\n") || "(None yet)";

      const prompt = `You are a neutral 5-Whys process facilitator.
SYSTEM RULE: Focus strictly on process gaps, handoffs, incentives, tooling, and missing guardrails. NEVER blame individuals.
CRITICAL REQUIREMENT: You MUST consider and synthesize ALL ${cleanedResponses.length} team responses below — do NOT focus only on the first response. Every perspective submitted by the team must be weighed.

Core Business Problem: ${coreProblem.title} — ${coreProblem.summary}
Previous Why Chain:
${priorChainText}

Current Question: ${currentQuestion}
ALL Team Responses (${cleanedResponses.length} total):
${cleanedResponses.map((text, i) => `${i + 1}. ${text}`).join("\n")}

Instructions:
1. Write a crisp 1-2 sentence \`themeSummary\` that synthesizes ALL ${cleanedResponses.length} responses together.
2. Propose exactly 3 distinct follow-up "Why" questions (\`candidateQuestions\`) that dig one level deeper into systemic process causes while collectively reflecting the full set of team responses above.`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              themeSummary: { type: Type.STRING },
              candidateQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ["themeSummary", "candidateQuestions"],
          },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text) as {
          themeSummary: string;
          candidateQuestions: string[];
        };
        if (
          parsed.themeSummary &&
          Array.isArray(parsed.candidateQuestions) &&
          parsed.candidateQuestions.length >= 3
        ) {
          return {
            themeSummary: parsed.themeSummary,
            candidateQuestions: [
              parsed.candidateQuestions[0],
              parsed.candidateQuestions[1],
              parsed.candidateQuestions[2],
            ],
          };
        }
      }
    } catch (err) {
      console.warn("Gemini generateFollowUpWhys fallback triggered:", err);
    }
  }

  // Fallback when API key is not configured: synthesize across ALL submitted responses
  const uniqueResponses = Array.from(new Set(cleanedResponses));
  const summaryJoined =
    uniqueResponses.length > 0
      ? uniqueResponses.map((t) => `"${t.slice(0, 70)}"`).join(" · ")
      : `"${coreProblem.title}"`;

  const r1 = uniqueResponses[0] ?? coreProblem.title;
  const r2 = uniqueResponses[1];
  const r3 = uniqueResponses[2];

  const q1 = `Why does our current process allow "${r1.slice(0, 75)}" to happen without an early guardrail?`;
  const q2 = r2
    ? `Why hasn't our workflow prevented "${r2.slice(0, 75)}" during handoffs or execution?`
    : `Why isn't there a shared checklist or handoff boundary preventing "${r1.slice(0, 65)}"?`;
  const q3 = r3
    ? `Why are "${r3.slice(0, 55)}" and the other surfaced gaps persisting across our team's tools and incentives?`
    : uniqueResponses.length > 1
      ? `Why do both "${r1.slice(0, 40)}" and "${r2!.slice(0, 40)}" keep happening in the same workflow?`
      : `Why do current team incentives or tools make workarounds easier than following the standard process?`;

  return {
    themeSummary: `Synthesized across ${uniqueResponses.length || 1} response${uniqueResponses.length === 1 ? "" : "s"}: ${summaryJoined.slice(0, 220)}.`,
    candidateQuestions: [q1, q2, q3],
  };
}

export interface DistilledTracksResult {
  tracks: Array<{
    id: string;
    theme: PrimaryTheme;
    title: string;
    expectedImpact: string;
  }>;
}

export async function distillActionTracks(
  coreProblem: CoreProblem,
  whyChain: WhyChainEntry[],
  primaryTheme: PrimaryTheme,
  rawSolutions: RawSubmission[]
): Promise<DistilledTracksResult> {
  const ai = getClient();
  if (ai && rawSolutions.length > 0) {
    try {
      const prompt = `You are a business operations strategist.
Deduplicate and distill these brainstormed "How" ideas into 5 to 7 crisp, actionable Work Tracks.
NEVER use developer jargon (no git, branch, merge, PR, commit).
Classify each track with theme: "Simplify" (removes steps/clutter), "Scale" (repeatability/templates/automation), or "Boundary" (clear limits/SLAs/decision rules). Prioritize the team's primary lens: ${primaryTheme}.

Core Business Problem: ${coreProblem.title}
Root Cause Chain: ${whyChain.map((w) => w.themeSummary).join(" -> ")}
Raw Ideas:
${rawSolutions.map((s, i) => `${i + 1}. ${s.text}`).join("\n")}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tracks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    theme: {
                      type: Type.STRING,
                      enum: ["Simplify", "Scale", "Boundary"],
                    },
                    title: { type: Type.STRING },
                    expectedImpact: { type: Type.STRING },
                  },
                  required: ["id", "theme", "title", "expectedImpact"],
                },
              },
            },
            required: ["tracks"],
          },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text) as DistilledTracksResult;
        if (Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
          return {
            tracks: parsed.tracks.map((t, idx) => ({
              id: generateId(`trk_${idx + 1}`),
              theme:
                t.theme === "Simplify" ||
                t.theme === "Scale" ||
                t.theme === "Boundary"
                  ? t.theme
                  : primaryTheme,
              title: t.title,
              expectedImpact: t.expectedImpact,
            })),
          };
        }
      }
    } catch (err) {
      console.warn("Gemini distillActionTracks fallback triggered:", err);
    }
  }

  const themes: PrimaryTheme[] = [
    primaryTheme,
    "Simplify",
    "Scale",
    "Boundary",
    primaryTheme,
  ];
  const baseIdeas =
    rawSolutions.length > 0
      ? rawSolutions.map((s) => s.text)
      : [
          "Create a 1-page intake checklist with required fields",
          "Establish a clear daily cutoff SLA for handoffs",
          "Build a repeatable template for customer confirmations",
          "Remove redundant approval steps slowing turnaround",
          "Set up a shared exception escalation rule",
        ];

  return {
    tracks: baseIdeas.slice(0, 6).map((idea, idx) => ({
      id: generateId(`trk_${idx + 1}`),
      theme: themes[idx % themes.length],
      title: idea.length > 70 ? `${idea.slice(0, 67)}...` : idea,
      expectedImpact: `Directly addresses the root cause via a ${themes[idx % themes.length]} process improvement.`,
    })),
  };
}

export interface SentimentResult {
  sentimentScore: number;
  summary: string;
}

export async function scoreCheckInSentiment(
  trackTitle: string,
  replyText: string,
  replyCode: "1" | "2" | "3" | "4"
): Promise<SentimentResult> {
  const ai = getClient();
  if (ai && replyText.trim()) {
    try {
      const prompt = `Score the momentum/sentiment of this business work-track progress check-in from -1.0 (severe friction or blocked) to +1.0 (strong positive momentum or completed).
Track: "${trackTitle}"
Reply Code: ${replyCode} (1=On track, 2=Friction, 3=Permanently blocked, 4=Finished/Ready for approval or adoption)
Note: "${replyText}"`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              sentimentScore: { type: Type.NUMBER },
              summary: { type: Type.STRING },
            },
            required: ["sentimentScore", "summary"],
          },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text) as SentimentResult;
        if (typeof parsed.sentimentScore === "number") {
          return {
            sentimentScore: Math.max(-1, Math.min(1, parsed.sentimentScore)),
            summary: parsed.summary || replyText,
          };
        }
      }
    } catch (err) {
      console.warn("Gemini scoreCheckInSentiment fallback triggered:", err);
    }
  }

  const defaultScore =
    replyCode === "4"
      ? 0.9
      : replyCode === "1"
        ? 0.65
        : replyCode === "2"
          ? -0.45
          : -0.95;

  return {
    sentimentScore: defaultScore,
    summary: replyText.trim() || `Status code ${replyCode} logged.`,
  };
}

export interface PivotTracksResult {
  tracks: Array<{
    id: string;
    theme: "Pivot";
    title: string;
    expectedImpact: string;
  }>;
}

export async function generatePivotTracks(
  coreProblem: CoreProblem,
  whyChain: WhyChainEntry[],
  lessonsLearned: string[]
): Promise<PivotTracksResult> {
  const ai = getClient();
  if (ai) {
    try {
      const prompt = `You are an executive operations turnaround advisor.
All previous queued tracks are exhausted, and the Core Business Problem is still Open.
Generate exactly 3 fresh, pragmatic "Pivot" Work Tracks that work AROUND the documented blockers and lessons learned.
NEVER use developer jargon.

Core Business Problem: ${coreProblem.title} — ${coreProblem.summary}
Why Chain: ${whyChain.map((w) => w.themeSummary).join(" -> ")}
Lessons Learned from Ruled-Out Tracks:
${lessonsLearned.map((l, i) => `${i + 1}. ${l}`).join("\n") || "(None documented)"}`;

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              tracks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    title: { type: Type.STRING },
                    expectedImpact: { type: Type.STRING },
                  },
                  required: ["id", "title", "expectedImpact"],
                },
              },
            },
            required: ["tracks"],
          },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text) as {
          tracks: Array<{ id: string; title: string; expectedImpact: string }>;
        };
        if (Array.isArray(parsed.tracks) && parsed.tracks.length > 0) {
          return {
            tracks: parsed.tracks.slice(0, 3).map((t, idx) => ({
              id: generateId(`trk_pivot_${idx + 1}`),
              theme: "Pivot",
              title: t.title,
              expectedImpact: t.expectedImpact,
            })),
          };
        }
      }
    } catch (err) {
      console.warn("Gemini generatePivotTracks fallback triggered:", err);
    }
  }

  return {
    tracks: [
      {
        id: generateId("trk_pivot_1"),
        theme: "Pivot",
        title: "Manual Daily Huddle Guardrail (Zero-Software Workaround)",
        expectedImpact:
          "Bypasses blocked tooling upgrades with a 5-minute daily stand-up handoff check.",
      },
      {
        id: generateId("trk_pivot_2"),
        theme: "Pivot",
        title: "Two-Tier Fast-Lane vs. Standard Queue Split",
        expectedImpact:
          "Isolates complex exceptions so routine orders consistently meet SLA targets.",
      },
      {
        id: generateId("trk_pivot_3"),
        theme: "Pivot",
        title: "Customer Self-Verification Sign-Off Form",
        expectedImpact:
          "Shifts specification confirmation upstream to eliminate mid-fulfillment rework.",
      },
    ],
  };
}
