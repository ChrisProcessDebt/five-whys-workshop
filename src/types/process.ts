export type StreamColor = "sky" | "indigo" | "teal" | "amber" | "emerald";
export type ProcessStatus =
  | "Active"
  | "Draft"
  | "Needs Improvement"
  | "Archived";
export type CadenceFrequency =
  | "on-demand"
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly"
  | "quarterly";
export type MonthlyRule = "first-day" | "last-day" | "specific-day";

export interface ProcessSchedule {
  frequency: CadenceFrequency;
  interval: number; // e.g., every 1 week, every 2 weeks
  dayOfWeek?: number; // 0 = Sun .. 6 = Sat
  monthlyRule?: MonthlyRule;
  dayOfMonth?: number; // 1..31
}
export type RunStatus = "In Progress" | "Awaiting Approval" | "Completed";
export type StreamRunStatus =
  | "Pending"
  | "In Progress"
  | "Awaiting Approval"
  | "Completed";

export interface CompanyMember {
  id?: string;
  email: string;
  displayName: string;
  role: "owner" | "member" | "collaborator" | "placeholder";
  domain: string;
  status?: "active" | "placeholder";
}

export interface CompanyDoc {
  id: string;
  name: string;
  domain: string;
  ownerUid: string;
  createdAt: string;
  memberEmails: string[];
  members: CompanyMember[];
  tools?: string[];
  toolLinks?: Record<string, string>;
}

export interface ImprovementFlag {
  note: string;
  flaggedBy: string;
  flaggedAt: string;
}

export interface ProcessTaskTemplate {
  id: string;
  title: string;
  ownerName: string;
  ownerNames?: string[];
  tool: string;
  tools?: string[];
  dayOffset: number; // relative to Launch Day (T0), e.g., -5, 0, +1, +7
  requiresApproval: boolean;
  approverName?: string | null;
  instructions?: string;
  linkUrl?: string;
  checklist?: string[];
  improvementFlag?: ImprovementFlag | null;
}

export interface ProcessStreamTemplate {
  id: string;
  name: string;
  color: StreamColor;
  ownerName: string;
  ownerNames?: string[];
  tool: string;
  tools?: string[];
  dayOffset: number; // target completion day relative to Launch Day (T0)
  dependsOnStreamId: string | null;
  requiresApproval: boolean;
  approverName?: string | null;
  improvementFlag?: ImprovementFlag | null;
  tasks: ProcessTaskTemplate[];
}

export interface ProcessDoc {
  id: string;
  name: string;
  description: string;
  ownerName: string;
  cadence: string;
  schedule?: ProcessSchedule;
  status: ProcessStatus;
  createdAt: string;
  updatedAt: string;
  streams: ProcessStreamTemplate[];
  linkedWorkshopId: string | null;
}

export interface TaskRunState {
  completed: boolean;
  completedBy?: string;
  completedAt?: string;
  note?: string;
  checklistDone?: Record<string, boolean>;
}

export interface StreamRunState {
  status: StreamRunStatus;
  approvedBy?: string;
  completedAt?: string;
  note?: string;
  tasks: Record<string, TaskRunState>;
}

export interface ProcessRunDoc {
  id: string;
  processId: string;
  processName: string;
  title: string;
  launchDate: string; // YYYY-MM-DD (T0)
  status: RunStatus;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
  streamStates: Record<string, StreamRunState>;
}
