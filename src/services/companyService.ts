import type { User } from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import type {
  CompanyDoc,
  CompanyMember,
  ProcessDoc,
  ProcessRunDoc,
} from "../types/process";
import { formatShortDate, generateId } from "../utils/dates";
import {
  buildInitialRunState,
  planRunCompletionAdvance,
} from "../utils/recurrence";

const GENERIC_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
]);

function stripId<T extends { id: string }>(obj: T): Omit<T, "id"> {
  const { id: _id, ...rest } = obj;
  return rest;
}

export function extractDomain(email: string): string {
  const parts = email.trim().toLowerCase().split("@");
  return parts.length === 2 ? parts[1] : "";
}

export function formatCompanyNameFromDomain(domain: string): string {
  if (!domain) return "My Company";
  const base = domain.split(".")[0] || domain;
  return base
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Finds all companies a signed-in user belongs to (by invited email or matching custom domain),
 * or auto-creates their primary company anchored to their email domain.
 */
export async function resolveUserCompanies(user: User): Promise<CompanyDoc[]> {
  const rawEmail = (user.email ?? "").trim();
  const email = rawEmail.toLowerCase();
  if (!email) return [];

  const domain = extractDomain(email);
  const isGeneric = GENERIC_DOMAINS.has(domain);
  const foundMap = new Map<string, CompanyDoc>();

  // 1. Companies where user is explicitly listed in memberEmails (supports cross-domain collaborators!)
  try {
    const qInvited = query(
      collection(db, "companies"),
      where("memberEmails", "array-contains", rawEmail)
    );
    const snap = await getDocs(qInvited);
    snap.docs.forEach((d) => {
      foundMap.set(d.id, { id: d.id, ...d.data() } as CompanyDoc);
    });
  } catch (err) {
    console.warn("Could not query invited companies:", err);
  }

  // 2. If corporate/custom domain (e.g. processdebt.com), check/create company keyed by domain
  if (!isGeneric && domain) {
    const domainDocRef = doc(db, "companies", domain);
    try {
      const domainSnap = await getDoc(domainDocRef);
      if (domainSnap.exists()) {
        const comp = { id: domainSnap.id, ...domainSnap.data() } as CompanyDoc;
        // Auto-add domain teammate to memberEmails if not already listed
        if (!comp.memberEmails.includes(email)) {
          const newMember: CompanyMember = {
            email,
            displayName: user.displayName || email.split("@")[0],
            role: "member",
            domain,
          };
          const updated: CompanyDoc = {
            ...comp,
            memberEmails: [...comp.memberEmails, email],
            members: [...comp.members, newMember],
          };
          await updateDoc(domainDocRef, {
            memberEmails: updated.memberEmails,
            members: updated.members,
          });
          foundMap.set(updated.id, updated);
        } else {
          foundMap.set(comp.id, comp);
        }
      } else {
        const created: CompanyDoc = {
          id: domain,
          name: formatCompanyNameFromDomain(domain),
          domain,
          ownerUid: user.uid,
          createdAt: new Date().toISOString(),
          memberEmails: [email],
          members: [
            {
              email,
              displayName: user.displayName || email.split("@")[0],
              role: "owner",
              domain,
            },
          ],
        };
        await setDoc(domainDocRef, stripId(created));
        foundMap.set(created.id, created);
      }
    } catch (err) {
      console.error("Failed resolving domain company:", err);
      throw err;
    }
  } else if (foundMap.size === 0) {
    // Generic email user not yet invited to any company -> create a personal company workspace
    const personalId = `company_${user.uid.slice(0, 12)}`;
    const personalRef = doc(db, "companies", personalId);
    const created: CompanyDoc = {
      id: personalId,
      name: `${user.displayName || email.split("@")[0]}'s Company`,
      domain: "",
      ownerUid: user.uid,
      createdAt: new Date().toISOString(),
      memberEmails: [email],
      members: [
        {
          email,
          displayName: user.displayName || email.split("@")[0],
          role: "owner",
          domain,
        },
      ],
    };
    await setDoc(personalRef, stripId(created));
    foundMap.set(created.id, created);
  }

  return Array.from(foundMap.values());
}

export function subscribeCompanyWorkspace(
  companyId: string,
  onUpdate: (data: {
    company: CompanyDoc | null;
    processes: ProcessDoc[];
    runs: ProcessRunDoc[];
  }) => void
): Unsubscribe {
  let company: CompanyDoc | null = null;
  let processes: ProcessDoc[] = [];
  let runs: ProcessRunDoc[] = [];

  const emit = () => onUpdate({ company, processes, runs });

  const u1 = onSnapshot(doc(db, "companies", companyId), (snap) => {
    company = snap.exists()
      ? ({ id: snap.id, ...snap.data() } as CompanyDoc)
      : null;
    emit();
  });

  const u2 = onSnapshot(
    collection(db, "companies", companyId, "processes"),
    (snap) => {
      processes = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as ProcessDoc)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      emit();
    }
  );

  const u3 = onSnapshot(
    collection(db, "companies", companyId, "runs"),
    (snap) => {
      runs = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }) as ProcessRunDoc)
        .sort((a, b) => b.launchDate.localeCompare(a.launchDate));
      emit();
    }
  );

  return () => {
    u1();
    u2();
    u3();
  };
}

export const DEFAULT_COMPANY_TOOLS = [
  "rss.com",
  "postiz.com",
  "Blog CMS",
  "Recording Studio",
  "Shared Drive",
  "Audio Editor",
  "Video Editor",
  "Apple & Spotify",
  "TikTok & YouTube",
];

export async function addCompanyPerson(
  company: CompanyDoc,
  params: {
    displayName: string;
    email?: string;
    asCollaborator: boolean;
  }
): Promise<CompanyMember> {
  const cleanName = params.displayName.trim();
  if (!cleanName) {
    throw new Error("Please enter a person's name.");
  }
  const cleanEmail = (params.email ?? "").trim().toLowerCase();
  if (params.asCollaborator && (!cleanEmail || !cleanEmail.includes("@"))) {
    throw new Error("A valid email is required to invite a collaborator.");
  }

  const existingByName = company.members.find(
    (m) => m.displayName.toLowerCase() === cleanName.toLowerCase()
  );

  // If upgrading an existing placeholder to a collaborator with email
  if (existingByName && params.asCollaborator && cleanEmail) {
    const collabDomain = extractDomain(cleanEmail);
    const upgraded: CompanyMember = {
      ...existingByName,
      email: cleanEmail,
      role: collabDomain === company.domain ? "member" : "collaborator",
      domain: collabDomain,
      status: "active",
    };
    const nextMembers = company.members.map((m) =>
      m.displayName.toLowerCase() === cleanName.toLowerCase() ? upgraded : m
    );
    const nextEmails = company.memberEmails.includes(cleanEmail)
      ? company.memberEmails
      : [...company.memberEmails, cleanEmail];
    await updateDoc(doc(db, "companies", company.id), {
      memberEmails: nextEmails,
      members: nextMembers,
    });
    return upgraded;
  }

  if (existingByName) {
    return existingByName;
  }

  const collabDomain = cleanEmail ? extractDomain(cleanEmail) : "";
  const newMember: CompanyMember = {
    id: generateId("mem"),
    displayName: cleanName,
    email: cleanEmail,
    role: params.asCollaborator
      ? collabDomain === company.domain
        ? "member"
        : "collaborator"
      : "placeholder",
    domain: collabDomain,
    status: params.asCollaborator ? "active" : "placeholder",
  };

  const nextEmails =
    params.asCollaborator &&
    cleanEmail &&
    !company.memberEmails.includes(cleanEmail)
      ? [...company.memberEmails, cleanEmail]
      : company.memberEmails;

  await updateDoc(doc(db, "companies", company.id), {
    memberEmails: nextEmails,
    members: [...company.members, newMember],
  });
  return newMember;
}

export function normalizeToolUrl(rawUrl?: string | null): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export async function addCompanyTool(
  company: CompanyDoc,
  toolName: string,
  toolUrl?: string
): Promise<string> {
  const clean = toolName.trim();
  if (!clean) throw new Error("Tool name cannot be empty.");
  const current = company.tools?.length ? company.tools : DEFAULT_COMPANY_TOOLS;
  const existing = current.find((t) => t.toLowerCase() === clean.toLowerCase());
  const finalName = existing ?? clean;
  const normalizedUrl = normalizeToolUrl(toolUrl);

  const updates: Record<string, unknown> = {};
  if (!existing) {
    updates.tools = [...current, finalName];
  }
  if (normalizedUrl) {
    updates.toolLinks = {
      ...(company.toolLinks ?? {}),
      [finalName]: normalizedUrl,
    };
  }
  if (Object.keys(updates).length > 0) {
    await updateDoc(doc(db, "companies", company.id), updates);
  }
  return finalName;
}

export async function saveCompanyToolLink(
  company: CompanyDoc,
  toolName: string,
  toolUrl: string
): Promise<void> {
  const clean = toolName.trim();
  if (!clean) return;
  const normalizedUrl = normalizeToolUrl(toolUrl);
  const nextLinks: Record<string, string> = { ...(company.toolLinks ?? {}) };
  for (const k of Object.keys(nextLinks)) {
    if (k.toLowerCase() === clean.toLowerCase()) {
      delete nextLinks[k];
    }
  }
  if (normalizedUrl) {
    nextLinks[clean] = normalizedUrl;
  }
  await updateDoc(doc(db, "companies", company.id), {
    toolLinks: nextLinks,
  });
}

export async function inviteCollaborator(
  company: CompanyDoc,
  email: string,
  displayName: string
): Promise<void> {
  await addCompanyPerson(company, {
    displayName: displayName.trim() || email.trim().split("@")[0],
    email,
    asCollaborator: true,
  });
}

export async function saveProcessDoc(
  companyId: string,
  process: ProcessDoc
): Promise<void> {
  const updated: ProcessDoc = {
    ...process,
    updatedAt: new Date().toISOString(),
  };
  await setDoc(
    doc(db, "companies", companyId, "processes", updated.id),
    stripId(updated)
  );
}

export async function archiveProcessDoc(
  companyId: string,
  process: ProcessDoc
): Promise<void> {
  await saveProcessDoc(companyId, {
    ...process,
    status: "Archived",
  });
}

export async function restoreProcessDoc(
  companyId: string,
  process: ProcessDoc
): Promise<void> {
  await saveProcessDoc(companyId, {
    ...process,
    status: "Active",
  });
}

export async function deleteProcessDoc(
  companyId: string,
  processId: string
): Promise<void> {
  await deleteDoc(doc(db, "companies", companyId, "processes", processId));
}

export async function launchProcessRun(params: {
  id?: string;
  companyId: string;
  process: ProcessDoc;
  title: string;
  launchDate: string;
  existingRuns?: ProcessRunDoc[];
}): Promise<ProcessRunDoc> {
  const now = new Date().toISOString();
  const { anchor, streamStates } = buildInitialRunState({
    process: params.process,
    launchDate: params.launchDate,
    existingRuns: params.existingRuns ?? [],
  });

  const run: ProcessRunDoc = {
    id: params.id ?? generateId("run"),
    processId: params.process.id,
    processName: params.process.name,
    title:
      params.title.trim() || `${params.process.name} — ${params.launchDate}`,
    launchDate: params.launchDate,
    status: "In Progress",
    recurrenceAnchor: anchor,
    createdAt: now,
    updatedAt: now,
    streamStates,
  };

  await setDoc(
    doc(db, "companies", params.companyId, "runs", run.id),
    stripId(run)
  );
  return run;
}

export async function advanceAfterRunCompleted(params: {
  companyId: string;
  process: ProcessDoc;
  completedRun: ProcessRunDoc;
  existingRuns: ProcessRunDoc[];
  completionDate: string;
}): Promise<ProcessRunDoc | null> {
  const plan = planRunCompletionAdvance({
    process: params.process,
    completedRun: params.completedRun,
    existingRuns: params.existingRuns,
    completionDate: params.completionDate,
  });

  if (plan.action === "noop") {
    return null;
  }

  if (plan.action === "link-existing") {
    await updateProcessRun(params.companyId, {
      ...params.completedRun,
      spawnedNextRunId: plan.existingRunId,
    });
    return null;
  }

  const created = await launchProcessRun({
    id: plan.nextRunId,
    companyId: params.companyId,
    process: params.process,
    title: `${params.process.name} — ${formatShortDate(plan.nextLaunchDate)}`,
    launchDate: plan.nextLaunchDate,
    existingRuns: [...params.existingRuns, params.completedRun],
  });

  await updateProcessRun(params.companyId, {
    ...params.completedRun,
    spawnedNextRunId: created.id,
  });

  return created;
}

export async function updateProcessRun(
  companyId: string,
  run: ProcessRunDoc
): Promise<void> {
  const updated: ProcessRunDoc = {
    ...run,
    updatedAt: new Date().toISOString(),
  };
  await setDoc(
    doc(db, "companies", companyId, "runs", updated.id),
    stripId(updated)
  );
}
