import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  Link2,
  Plus,
  UserPlus,
  Wrench,
} from "lucide-react";
import type { CompanyDoc, StreamColor } from "../types/process";
import {
  DEFAULT_COMPANY_TOOLS,
  saveCompanyToolLink,
} from "../services/companyService";

/* -------------------------------------------------------------------------- */
/*  1. Visual Color Swatch Picker                                             */
/* -------------------------------------------------------------------------- */

const SWATCH_OPTIONS: Array<{ value: StreamColor; hex: string; label: string }> =
  [
    { value: "sky", hex: "#0284c7", label: "Sky" },
    { value: "indigo", hex: "#4f46e5", label: "Indigo" },
    { value: "teal", hex: "#0d9488", label: "Teal" },
    { value: "amber", hex: "#d97706", label: "Amber" },
    { value: "emerald", hex: "#059669", label: "Emerald" },
  ];

interface ColorSwatchPickerProps {
  value: StreamColor;
  onChange: (color: StreamColor) => void;
}

export function ColorSwatchPicker({ value, onChange }: ColorSwatchPickerProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const current =
    SWATCH_OPTIONS.find((s) => s.value === value) ?? SWATCH_OPTIONS[0];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={`Stream color: ${current.label}`}
        className="flex h-[30px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs hover:bg-slate-50"
      >
        <span
          className="h-3.5 w-3.5 rounded-full border border-black/10"
          style={{ backgroundColor: current.hex }}
        />
        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-1 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
          {SWATCH_OPTIONS.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                title={opt.label}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex h-6 w-6 items-center justify-center rounded-full transition ${
                  active ? "ring-2 ring-slate-900 ring-offset-1" : "hover:scale-110"
                }`}
                style={{ backgroundColor: opt.hex }}
              >
                {active && <Check className="h-3.5 w-3.5 text-white" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. Owner / Approver Picker (Single or Multi-Select + Add Person Inline)   */
/* -------------------------------------------------------------------------- */

interface OwnerPickerProps {
  company: CompanyDoc;
  currentUserName: string;
  selectedNames: string[];
  multi?: boolean;
  placeholder?: string;
  onChange: (names: string[]) => void;
  onAddPerson: (params: {
    displayName: string;
    email?: string;
    asCollaborator: boolean;
  }) => Promise<string>;
}

export function OwnerPicker({
  company,
  currentUserName,
  selectedNames,
  multi = false,
  placeholder = "Select owner...",
  onChange,
  onAddPerson,
}: OwnerPickerProps) {
  const [open, setOpen] = useState(false);
  const [addingMode, setAddingMode] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [asCollaborator, setAsCollaborator] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setAddingMode(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function toggleName(name: string) {
    if (!multi) {
      onChange([name]);
      setOpen(false);
      return;
    }
    if (selectedNames.includes(name)) {
      onChange(selectedNames.filter((n) => n !== name));
    } else {
      onChange([...selectedNames, name]);
    }
  }

  async function handleSaveNewPerson() {
    if (!newName.trim()) {
      setErr("Enter a name.");
      return;
    }
    if (asCollaborator && (!newEmail.trim() || !newEmail.includes("@"))) {
      setErr("Enter a valid email to invite as collaborator.");
      return;
    }
    setErr(null);
    setSaving(true);
    try {
      const createdName = await onAddPerson({
        displayName: newName.trim(),
        email: asCollaborator ? newEmail.trim() : "",
        asCollaborator,
      });
      if (multi) {
        if (!selectedNames.includes(createdName)) {
          onChange([...selectedNames, createdName]);
        }
      } else {
        onChange([createdName]);
        setOpen(false);
      }
      setNewName("");
      setNewEmail("");
      setAsCollaborator(false);
      setAddingMode(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not add person.");
    } finally {
      setSaving(false);
    }
  }

  const label =
    selectedNames.length > 0 ? selectedNames.join(", ") : placeholder;

  return (
    <div ref={ref} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-left text-xs text-slate-900 hover:bg-slate-50"
      >
        <span
          className={`truncate ${
            selectedNames.length === 0 ? "text-slate-400" : "font-medium"
          }`}
        >
          {label}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="max-h-44 space-y-0.5 overflow-y-auto">
            {!multi && selectedNames.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  onChange([]);
                  setOpen(false);
                }}
                className="w-full rounded-md px-2 py-1 text-left text-[11px] text-slate-400 hover:bg-slate-50"
              >
                Clear selection
              </button>
            )}
            {company.members.map((m) => {
              const selected = selectedNames.includes(m.displayName);
              const isMe =
                m.displayName.toLowerCase() === currentUserName.toLowerCase();
              const isPlaceholder =
                m.status === "placeholder" || m.role === "placeholder";
              return (
                <button
                  key={m.id ?? `${m.displayName}_${m.email}`}
                  type="button"
                  onClick={() => toggleName(m.displayName)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                    selected
                      ? "bg-sky-50 font-semibold text-sky-900"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="truncate">
                    {m.displayName}
                    {isMe ? " (You)" : ""}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {isPlaceholder ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800">
                        Placeholder
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-emerald-700">
                        {m.role}
                      </span>
                    )}
                    {selected && <Check className="h-3.5 w-3.5 text-sky-600" />}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-2 border-t border-slate-100 pt-2">
            {!addingMode ? (
              <button
                type="button"
                onClick={() => setAddingMode(true)}
                className="flex w-full items-center justify-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
              >
                <UserPlus className="h-3.5 w-3.5" />+ Add Person (Placeholder or
                Collaborator)
              </button>
            ) : (
              <div className="space-y-2 rounded-lg bg-slate-50 p-2">
                {err && <p className="text-[10px] font-medium text-red-600">{err}</p>}
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Name (e.g., Toby or Enrique)"
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={asCollaborator}
                    onChange={(e) => setAsCollaborator(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  Invite as Collaborator (add email)
                </label>
                {asCollaborator && (
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="name@domain.com"
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  />
                )}
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAddingMode(false);
                      setErr(null);
                    }}
                    className="rounded px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveNewPerson()}
                    className="rounded bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    {saving
                      ? "Adding..."
                      : asCollaborator
                        ? "Add & Invite"
                        : "Add Placeholder"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. Company Tool / Software Picker (Optional + Inline Add Tool)            */
/* -------------------------------------------------------------------------- */

interface ToolPickerProps {
  company: CompanyDoc;
  selectedTools: string[];
  onChange: (tools: string[]) => void;
  onAddTool: (toolName: string, toolUrl?: string) => Promise<string>;
}

export function resolveToolUrl(
  company: CompanyDoc | null | undefined,
  toolName: string
): string | null {
  const clean = toolName.trim().toLowerCase();
  if (!clean || !company?.toolLinks) return null;
  for (const [k, v] of Object.entries(company.toolLinks)) {
    if (k.trim().toLowerCase() === clean && v?.trim()) {
      return v.trim();
    }
  }
  return null;
}

export function ToolBadgeList({
  company,
  toolText,
  variant = "pill",
  className = "",
}: {
  company: CompanyDoc;
  toolText?: string | null;
  variant?: "pill" | "inline";
  className?: string;
}) {
  const tools = (toolText ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tools.length === 0) return null;

  if (variant === "inline") {
    return (
      <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
        {tools.map((tool, idx) => {
          const url = resolveToolUrl(company, tool);
          return (
            <span key={`${tool}_${idx}`} className="inline-flex items-center">
              {idx > 0 && <span className="mr-1 text-slate-400">,</span>}
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  title={`Open ${tool} (${url})`}
                  className="inline-flex items-center gap-0.5 font-semibold text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900"
                >
                  {tool}
                  <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                </a>
              ) : (
                <span>{tool}</span>
              )}
            </span>
          );
        })}
      </span>
    );
  }

  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
      {tools.map((tool, idx) => {
        const url = resolveToolUrl(company, tool);
        return url ? (
          <a
            key={`${tool}_${idx}`}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={`Open ${tool} (${url})`}
            className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 ring-1 ring-sky-200/80 transition hover:bg-sky-100 hover:text-sky-900"
          >
            {tool}
            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
          </a>
        ) : (
          <span
            key={`${tool}_${idx}`}
            className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
          >
            {tool}
          </span>
        );
      })}
    </span>
  );
}

export function ToolPicker({
  company,
  selectedTools,
  onChange,
  onAddTool,
}: ToolPickerProps) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newTool, setNewTool] = useState("");
  const [newToolUrl, setNewToolUrl] = useState("");
  const [editingLinkTool, setEditingLinkTool] = useState<string | null>(null);
  const [draftLinkUrl, setDraftLinkUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setAdding(false);
        setEditingLinkTool(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const catalog = company.tools?.length ? company.tools : DEFAULT_COMPANY_TOOLS;

  function toggleTool(tool: string) {
    if (selectedTools.includes(tool)) {
      onChange(selectedTools.filter((t) => t !== tool));
    } else {
      onChange([...selectedTools, tool]);
    }
  }

  async function handleAdd() {
    if (!newTool.trim()) return;
    setSaving(true);
    try {
      const saved = await onAddTool(newTool.trim(), newToolUrl.trim() || undefined);
      if (!selectedTools.includes(saved)) {
        onChange([...selectedTools, saved]);
      }
      setNewTool("");
      setNewToolUrl("");
      setAdding(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveInlineLink(toolName: string) {
    setSaving(true);
    try {
      await saveCompanyToolLink(company, toolName, draftLinkUrl);
      setEditingLinkTool(null);
      setDraftLinkUrl("");
    } finally {
      setSaving(false);
    }
  }

  const label =
    selectedTools.length > 0 ? selectedTools.join(", ") : "Tool(s) (optional)";

  return (
    <div ref={ref} className="relative w-full">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-left text-xs text-slate-900 hover:bg-slate-50"
      >
        <span
          className={`truncate ${
            selectedTools.length === 0 ? "text-slate-400" : "font-medium"
          }`}
        >
          {label}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 z-50 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="max-h-52 space-y-0.5 overflow-y-auto">
            {selectedTools.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="w-full rounded-md px-2 py-1 text-left text-[11px] text-slate-400 hover:bg-slate-50"
              >
                Clear selected tools
              </button>
            )}
            {catalog.map((t) => {
              const active = selectedTools.includes(t);
              const existingUrl = resolveToolUrl(company, t);
              const isEditingThis = editingLinkTool === t;
              return (
                <div key={t} className="rounded-lg">
                  <div
                    className={`flex w-full items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-left text-xs ${
                      active
                        ? "bg-indigo-50 font-semibold text-indigo-900"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleTool(t)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <Wrench className="h-3 w-3 shrink-0 text-slate-400" />
                      <span className="truncate">{t}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-1">
                      {existingUrl && (
                        <a
                          href={existingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={`Open ${t} (${existingUrl})`}
                          className="rounded p-0.5 text-sky-600 hover:bg-sky-100"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isEditingThis) {
                            setEditingLinkTool(null);
                          } else {
                            setEditingLinkTool(t);
                            setDraftLinkUrl(existingUrl ?? "");
                          }
                        }}
                        title={existingUrl ? "Edit tool link" : "Add link to tool"}
                        className={`rounded p-0.5 transition ${
                          existingUrl
                            ? "text-sky-600 hover:bg-sky-100"
                            : "text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                        }`}
                      >
                        <Link2 className="h-3 w-3" />
                      </button>
                      {active && (
                        <Check className="h-3.5 w-3.5 text-indigo-600" />
                      )}
                    </div>
                  </div>
                  {isEditingThis && (
                    <div className="mt-1 mb-1 flex items-center gap-1 rounded-lg bg-slate-50 p-1.5">
                      <input
                        type="text"
                        value={draftLinkUrl}
                        onChange={(e) => setDraftLinkUrl(e.target.value)}
                        placeholder="https://app.example.com"
                        className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                      />
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveInlineLink(t)}
                        className="rounded bg-sky-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        Save
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-2 border-t border-slate-100 pt-2">
            {!adding ? (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex w-full items-center justify-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Tool to Company Catalog
              </button>
            ) : (
              <div className="space-y-1.5 rounded-lg bg-slate-50 p-2">
                <input
                  type="text"
                  value={newTool}
                  onChange={(e) => setNewTool(e.target.value)}
                  placeholder="Tool name (e.g., Notion, Descript)"
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
                <input
                  type="text"
                  value={newToolUrl}
                  onChange={(e) => setNewToolUrl(e.target.value)}
                  placeholder="Link / URL (optional, e.g., https://notion.so)"
                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAdding(false);
                      setNewTool("");
                      setNewToolUrl("");
                    }}
                    className="rounded px-2 py-1 text-[11px] text-slate-500 hover:bg-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleAdd()}
                    className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
