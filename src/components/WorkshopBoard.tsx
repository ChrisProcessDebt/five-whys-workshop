import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { FIRESTORE_DATABASE_ID } from "../lib/firebase";
import { signOutUser } from "../services/authService";
import {
  createWorkshop,
  deleteWorkshop,
  listUserWorkshops,
  updateWorkshop,
} from "../services/firestoreService";
import type { Workshop, WorkshopInput, WorkshopStatus } from "../types/workshop";

interface WorkshopBoardProps {
  user: User;
}

const EMPTY_FORM: WorkshopInput = {
  title: "",
  problemStatement: "",
  whys: ["", "", "", "", ""],
  rootCause: "",
  actionItem: "",
  status: "draft",
};

export function WorkshopBoard({ user }: WorkshopBoardProps) {
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<WorkshopInput>(EMPTY_FORM);

  const loadWorkshops = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listUserWorkshops(user.uid);
      setWorkshops(items);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load workshops."
      );
    } finally {
      setLoading(false);
    }
  }, [user.uid]);

  useEffect(() => {
    void loadWorkshops();
  }, [loadWorkshops]);

  function handleWhyChange(index: number, value: string) {
    setForm((prev) => {
      const nextWhys = [...prev.whys];
      nextWhys[index] = value;
      return { ...prev, whys: nextWhys };
    });
  }

  function startEdit(workshop: Workshop) {
    const paddedWhys = [...workshop.whys];
    while (paddedWhys.length < 5) paddedWhys.push("");
    setEditingId(workshop.id);
    setForm({
      title: workshop.title,
      problemStatement: workshop.problemStatement,
      whys: paddedWhys.slice(0, 5),
      rootCause: workshop.rootCause,
      actionItem: workshop.actionItem,
      status: workshop.status,
    });
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!form.title.trim() || !form.problemStatement.trim()) {
      setError("Title and problem statement are required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        await updateWorkshop(editingId, form);
      } else {
        await createWorkshop(user.uid, form);
      }
      resetForm();
      await loadWorkshops();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save workshop.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    try {
      await deleteWorkshop(id);
      if (editingId === id) {
        resetForm();
      }
      await loadWorkshops();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete workshop."
      );
    }
  }

  const userIdentity =
    user.displayName || user.email || user.phoneNumber || user.uid;

  return (
    <div className="dashboard">
      <header className="topbar">
        <div>
          <h1>Five Whys Workshop</h1>
          <p className="subtitle">
            Signed in as <strong>{userIdentity}</strong> · Firestore DB:{" "}
            <code>{FIRESTORE_DATABASE_ID}</code>
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void signOutUser()}
        >
          Sign Out
        </button>
      </header>

      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}

      <div className="workspace-grid">
        <form onSubmit={handleSubmit} className="panel stack">
          <div className="panel-header">
            <h2>{editingId ? "Edit Session" : "New 5 Whys Session"}</h2>
            {editingId && (
              <button type="button" className="btn-link" onClick={resetForm}>
                Cancel Edit
              </button>
            )}
          </div>

          <label className="field">
            <span>Session Title</span>
            <input
              type="text"
              required
              maxLength={120}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Checkout API timeout on Friday deploy"
            />
          </label>

          <label className="field">
            <span>Problem Statement</span>
            <textarea
              required
              rows={2}
              maxLength={500}
              value={form.problemStatement}
              onChange={(e) =>
                setForm({ ...form, problemStatement: e.target.value })
              }
              placeholder="What happened?"
            />
          </label>

          <div className="whys-list">
            {form.whys.map((why, index) => (
              <label key={index} className="field">
                <span>Why #{index + 1}</span>
                <input
                  type="text"
                  maxLength={500}
                  value={why}
                  onChange={(e) => handleWhyChange(index, e.target.value)}
                  placeholder={`Why did ${
                    index === 0 ? "the problem" : `Why #${index}`
                  } occur?`}
                />
              </label>
            ))}
          </div>

          <label className="field">
            <span>Root Cause</span>
            <textarea
              rows={2}
              maxLength={500}
              value={form.rootCause}
              onChange={(e) => setForm({ ...form, rootCause: e.target.value })}
              placeholder="Underlying systemic cause"
            />
          </label>

          <label className="field">
            <span>Action Item</span>
            <input
              type="text"
              maxLength={500}
              value={form.actionItem}
              onChange={(e) => setForm({ ...form, actionItem: e.target.value })}
              placeholder="Preventative fix and owner"
            />
          </label>

          <label className="field">
            <span>Status</span>
            <select
              value={form.status}
              onChange={(e) =>
                setForm({ ...form, status: e.target.value as WorkshopStatus })
              }
            >
              <option value="draft">Draft</option>
              <option value="completed">Completed</option>
            </select>
          </label>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving
              ? "Saving..."
              : editingId
                ? "Update Session"
                : "Save Session"}
          </button>
        </form>

        <section className="panel stack">
          <div className="panel-header">
            <h2>Saved Sessions</h2>
            <button
              type="button"
              className="btn-link"
              onClick={() => void loadWorkshops()}
              disabled={loading}
            >
              {loading ? "Loading..." : "Refresh"}
            </button>
          </div>

          {loading ? (
            <p className="muted">Querying Firestore pipeline...</p>
          ) : workshops.length === 0 ? (
            <p className="muted">
              No sessions yet. Create your first Five Whys analysis on the left.
            </p>
          ) : (
            <ul className="session-list">
              {workshops.map((item) => (
                <li key={item.id} className="session-item">
                  <div className="session-head">
                    <h3>{item.title}</h3>
                    <span className={`badge badge-${item.status}`}>
                      {item.status}
                    </span>
                  </div>
                  <p className="session-problem">{item.problemStatement}</p>
                  {item.rootCause && (
                    <p className="session-meta">
                      <strong>Root cause:</strong> {item.rootCause}
                    </p>
                  )}
                  <div className="session-actions">
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => startEdit(item)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-link danger"
                      onClick={() => void handleDelete(item.id)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
