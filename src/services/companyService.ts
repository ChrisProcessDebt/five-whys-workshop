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
  StreamRunState,
} from "../types/process";
import { generateId } from "../utils/dates";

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

export async function inviteCollaborator(
  company: CompanyDoc,
  email: string,
  displayName: string
): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    throw new Error("Please enter a valid email address.");
  }
  if (company.memberEmails.includes(cleanEmail)) {
    throw new Error(`${cleanEmail} is already in ${company.name}.`);
  }
  const collabDomain = extractDomain(cleanEmail);
  const newMember: CompanyMember = {
    email: cleanEmail,
    displayName: displayName.trim() || cleanEmail.split("@")[0],
    role: collabDomain === company.domain ? "member" : "collaborator",
    domain: collabDomain,
  };
  await updateDoc(doc(db, "companies", company.id), {
    memberEmails: [...company.memberEmails, cleanEmail],
    members: [...company.members, newMember],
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

export async function deleteProcessDoc(
  companyId: string,
  processId: string
): Promise<void> {
  await deleteDoc(doc(db, "companies", companyId, "processes", processId));
}

export async function launchProcessRun(params: {
  companyId: string;
  process: ProcessDoc;
  title: string;
  launchDate: string;
}): Promise<ProcessRunDoc> {
  const now = new Date().toISOString();
  const streamStates: Record<string, StreamRunState> = {};

  for (const stream of params.process.streams) {
    const tasks: StreamRunState["tasks"] = {};
    for (const task of stream.tasks) {
      tasks[task.id] = { completed: false };
    }
    streamStates[stream.id] = {
      status: stream.dependsOnStreamId ? "Pending" : "In Progress",
      tasks,
    };
  }

  const run: ProcessRunDoc = {
    id: generateId("run"),
    processId: params.process.id,
    processName: params.process.name,
    title: params.title.trim() || `${params.process.name} — ${params.launchDate}`,
    launchDate: params.launchDate,
    status: "In Progress",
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
