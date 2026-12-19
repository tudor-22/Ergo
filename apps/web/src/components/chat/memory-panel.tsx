"use client";

import type { Memory, MemoryType, ReasoningEffort } from "@ergo/shared";
import { useCallback, useEffect, useRef, useState } from "react";

import { ArrowLeft, ArrowUpRight, Pencil, Search, X } from "lucide-react";
import { sections, groups, type Section } from "./settings-sections";
import { PreferencesForm } from "./workspace-preferences";
import type { Preferences } from "./workspace-client";
import { EnginePanel } from "./engine-panel";
import { AgentPanel } from "./agent-panel";
import { ConnectionsPanel } from "./connections-panel";
import { SchedulePanel } from "./schedule-panel";
import { SkillsPanel } from "./skills-panel";
import { ProfilePanel, type Profile } from "./profile-panel";
import styles from "./memory-panel.module.css";
import type { ThemeMode } from "../../lib/theme";

const MEMORY_TYPES: MemoryType[] = [
  "preference",
  "fact",
  "project",
  "goal",
  "relationship",
  "event",
  "habit",
  "instruction",
  "technical_context",
  "professional_context",
  "temporal",
];

function typeLabel(type: MemoryType): string {
  return type
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export type SettingsTab = "menu" | Section;

export type SettingsUser = {
  name: string | null;
  email: string;
  image: string | null;
};

export function MemoryPanel({
  sharedMemory,
  preferences,
  savePreferences,
  open,
  onClose,
  onReplayTour,
  user,
  onDeleteThread,
  canDeleteThread = true,
  initialTab = "account",
  reasoningEffort = "medium",
  onReasoningEffortChange = () => undefined,
  themeMode = "auto",
  onThemeModeChange = () => undefined,
  showThinking = false,
  onShowThinkingChange = () => undefined,
  interactiveUi = false,
  onInteractiveUiChange = () => undefined,
  onProfileChange = () => undefined,
}: {
  open: boolean;
  sharedMemory?: boolean;
  preferences?: Preferences;
  savePreferences?: (patch: Preferences) => Promise<void>;
  onClose: () => void;
  onReplayTour?: () => void;
  user: SettingsUser;
  onDeleteThread: () => void;
  canDeleteThread?: boolean;
  initialTab?: SettingsTab;
  reasoningEffort?: ReasoningEffort;
  onReasoningEffortChange?: (effort: ReasoningEffort) => void;
  themeMode?: ThemeMode;
  onThemeModeChange?: (mode: ThemeMode) => void;
  showThinking?: boolean;
  onShowThinkingChange?: (value: boolean) => void;
  interactiveUi?: boolean;
  onInteractiveUiChange?: (value: boolean) => void;
  /** The name or photo was changed. */
  onProfileChange?: (profile: Profile) => void;
}) {
  const [items, setItems] = useState<Memory[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Section>(
    initialTab === "menu" ? "account" : initialTab,
  );
  const [filter, setFilter] = useState("");
  const [browsing, setBrowsing] = useState(initialTab === "menu");
  const dialogRef = useRef<HTMLDialogElement>(null);
  function selectTab(tab: Section) {
    setActiveTab(tab);
    setBrowsing(false);
    setFilter("");
  }
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftContent, setDraftContent] = useState("");
  const [draftType, setDraftType] = useState<MemoryType>("fact");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [savingReasoning, setSavingReasoning] = useState(false);
  const [reasoningError, setReasoningError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/memory?includeInvalidated=1", {
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Memory could not be loaded.");
      const payload = (await response.json()) as { items: Memory[] };
      setItems(payload.items);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Memory could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => void load());
    const dialog = dialogRef.current!;
    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute("open", "");
    return () => dialog.close?.();
  }, [load, open]);

  const startEditing = (memory: Memory) => {
    setEditingId(memory.id);
    setDraftContent(memory.content);
    setDraftType(memory.type);
    setError(null);
  };

  const save = async (id: string) => {
    const content = draftContent.trim();
    if (!content || saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/memory/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, type: draftType }),
      });
      const payload = (await response.json().catch(() => null)) as
        | (Memory & { error?: string })
        | null;
      if (!response.ok || !payload || payload.error) {
        throw new Error(payload?.error ?? "Memory could not be updated.");
      }
      setItems((current) =>
        current.map((memory) =>
          memory.id === id ? (payload as Memory) : memory,
        ),
      );
      setEditingId(null);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Memory could not be updated.",
      );
    } finally {
      setSaving(false);
    }
  };

  const remove = async (memory: Memory) => {
    if (deletingId) return;
    setDeletingId(memory.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/memory/${encodeURIComponent(memory.id)}`,
        {
          method: "DELETE",
        },
      );
      if (!response.ok) throw new Error("Memory could not be deleted.");
      setItems((current) => current.filter((item) => item.id !== memory.id));
      setConfirmDeleteId(null);
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Memory could not be deleted.",
      );
    } finally {
      setDeletingId(null);
    }
  };

  const saveReasoningEffort = async (effort: ReasoningEffort) => {
    if (effort === reasoningEffort || savingReasoning) return;
    setSavingReasoning(true);
    setReasoningError(null);
    try {
      const response = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reasoningEffort: effort }),
      });
      const payload = (await response.json().catch(() => null)) as {
        user?: { reasoningEffort?: ReasoningEffort };
        error?: string;
      } | null;
      if (!response.ok || payload?.user?.reasoningEffort !== effort) {
        throw new Error(
          payload?.error ?? "Reasoning effort could not be updated.",
        );
      }
      onReasoningEffortChange(effort);
    } catch (saveError) {
      setReasoningError(
        saveError instanceof Error
          ? saveError.message
          : "Reasoning effort could not be updated.",
      );
    } finally {
      setSavingReasoning(false);
    }
  };

  if (!open) return null;
  const needle = query.trim().toLocaleLowerCase("en-GB");
  const visible =
    activeTab === "memory" || activeTab === "history"
      ? items
          .filter(
            (memory) =>
              memory.status ===
              (activeTab === "memory" ? "active" : "invalidated"),
          )
          .filter(
            (memory) =>
              !needle ||
              memory.content.toLocaleLowerCase("en-GB").includes(needle) ||
              memory.type.toLocaleLowerCase("en-GB").includes(needle),
          )
      : [];
  const [, tabTitle, description] = sections[activeTab];
  const lookup = filter.trim().toLowerCase();
  const matches = groups
    .map(([label, tabs]) => ({
      label,
      tabs: tabs.filter((key) =>
        [
          label,
          ...sections[key].slice(1),
          key,
          key === "appearance"
            ? "intelligent ui interactive visuals thinking dark light theme"
            : "",
          key === "notifications" ? "sound alerts preview" : "",
          key === "account" ? "reasoning name email" : "",
          key === "personalization" ? "instructions shared memory" : "",
          key === "help" ? "keyboard shortcuts" : "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(lookup),
      ),
    }))
    .filter((group) => group.tabs.length);
  return (
    <dialog
      ref={dialogRef}
      className={styles.layer}
      aria-label="Settings"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className={styles.panel} data-browsing={browsing}>
        <button type="button" aria-label="Close settings" className={styles.dismiss} onClick={onClose}>
          <X size={18} />
        </button>
        <aside className={styles.settingsNav} aria-label="Settings navigation">
          <div className={styles.brand}><span aria-hidden="true" />Settings</div>
          <label className={styles.findSettings}>
            <Search />
            <input
              type="search"
              aria-label="Search settings"
              placeholder="Find a setting"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && matches.length)
                  selectTab(matches[0].tabs[0]);
              }}
            />
          </label>
          <nav>
            {!lookup && (
              <div>

                <button
                  type="button"
                  aria-label="Edit profile"
                  onClick={() => selectTab("profile")}
                >
                  <span className={styles.menuAvatar} aria-hidden="true">
                    {user.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={user.image} alt="" />
                    ) : (
                      (user.name || user.email).slice(0, 1).toUpperCase()
                    )}
                  </span>
                  <span className={styles.navName}>
                    {user.name || "Local user"}
                  </span>
                  <ArrowUpRight />
                </button>
              </div>
            )}
            {matches.map(({ label, tabs }) => (
              <div key={label}>
                <p>{label}</p>
                {tabs.map((key) => {
                  const [Icon, name] = sections[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-current={key === activeTab ? "page" : undefined}
                      onClick={() => selectTab(key)}
                    >
                      <Icon />
                      {name}
                    </button>
                  );
                })}
              </div>
            ))}
            {!matches.length && <p role="status">No settings found</p>}
          </nav>
        </aside>
        <div className={styles.pageScroll} key={activeTab}>
          <section
            className={styles.contentPane}
            id="settings-panel"
            aria-label={tabTitle}
          >
            <button
              type="button"
              className={styles.mobileBack}
              onClick={() => setBrowsing(true)}
            >
              <ArrowLeft />
              Settings
            </button>
            <header className={styles.pageHead}>
              <h2>{tabTitle}</h2>
              <p>{description}</p>
            </header>
            {activeTab === "memory" || activeTab === "history" ? (
              <label className={styles.search}>
                <Search size={16} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search memory"
                  aria-label="Search memory"
                />
              </label>
            ) : null}

            {activeTab === "help" ? (
              <section className={styles.group} aria-label="Keyboard shortcuts">
                {onReplayTour && <div className={styles.row}>
                  <span>Getting started</span>
                  <button type="button" className={styles.pillButton} onClick={onReplayTour}>Replay tour</button>
                </div>}
                {[
                  ["New chat", "⌘ ⇧ O"],
                  ["Search chats", "⌘ K"],
                  ["Send message", "Enter"],
                  ["Insert a new line", "Shift + Enter"],
                  ["Close settings", "Esc"],
                ].map(([title, key]) => (
                  <div className={styles.row} key={title}>
                    <span>{title}</span>
                    <kbd>{key}</kbd>
                  </div>
                ))}
                <p className={styles.settingStatus}>
                  Use Ctrl in place of ⌘ on Windows and Linux. Type @ to mention
                  a file, or / to browse commands.
                </p>
              </section>
            ) : activeTab === "general" ||
              activeTab === "notifications" ||
              activeTab === "personalization" ||
              activeTab === "voice" ||
              activeTab === "permissions" ||
              activeTab === "services" ? (
              <PreferencesForm
                key={activeTab}
                section={activeTab}
                value={preferences ?? {}}
                save={savePreferences}
              />
            ) : activeTab === "profile" ? (
              <ProfilePanel
                profile={{ name: user.name, image: user.image }}
                email={user.email}
                onChange={onProfileChange}
              />
            ) : activeTab === "memory" || activeTab === "history" ? (
              <>
                {error ? (
                  <p className={styles.error} role="alert">
                    {error}
                  </p>
                ) : null}
                {loading && items.length === 0 ? (
                  <p className={styles.state}>Loading memory…</p>
                ) : null}
                {!loading && visible.length === 0 ? (
                  <p className={styles.state}>
                    {needle
                      ? "No memories match that search."
                      : activeTab === "memory"
                        ? "Nothing remembered yet."
                        : "No past memories yet."}
                  </p>
                ) : null}

                <div className={styles.list}>
                  {visible.map((memory) => {
                    const editing = editingId === memory.id;
                    return (
                      <article
                        key={memory.id}
                        className={styles.item}
                        data-status={memory.status}
                      >
                        <div className={styles.itemHead}>
                          <span className={styles.type}>
                            {typeLabel(memory.type)}
                          </span>
                          {memory.status === "invalidated" ? (
                            <span className={styles.invalidated}>Previous</span>
                          ) : null}
                        </div>

                        {editing ? (
                          <div className={styles.editForm}>
                            <textarea
                              value={draftContent}
                              rows={4}
                              maxLength={800}
                              aria-label="Memory content"
                              onChange={(event) =>
                                setDraftContent(event.target.value)
                              }
                            />
                            <select
                              value={draftType}
                              aria-label="Memory type"
                              onChange={(event) =>
                                setDraftType(event.target.value as MemoryType)
                              }
                            >
                              {MEMORY_TYPES.map((type) => (
                                <option key={type} value={type}>
                                  {typeLabel(type)}
                                </option>
                              ))}
                            </select>
                            <div className={styles.editActions}>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                disabled={saving}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                className={styles.save}
                                onClick={() => void save(memory.id)}
                                disabled={saving || !draftContent.trim()}
                              >
                                {saving ? "Saving…" : "Save"}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className={styles.content}>{memory.content}</p>
                            <div className={styles.meta}>
                              <span>
                                {Math.round(memory.importance * 100)}% important
                              </span>
                              <span>
                                {Math.round(memory.confidence * 100)}% confident
                              </span>
                              {memory.validUntil ? (
                                <span>
                                  Until {formatDate(memory.validUntil)}
                                </span>
                              ) : null}
                            </div>
                            {memory.status === "active" ? (
                              <div className={styles.actions}>
                                {confirmDeleteId === memory.id ? (
                                  <>
                                    <span className={styles.confirmText}>
                                      Delete this memory?
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      disabled={deletingId === memory.id}
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.delete}
                                      onClick={() => void remove(memory)}
                                      disabled={deletingId === memory.id}
                                    >
                                      {deletingId === memory.id
                                        ? "Deleting…"
                                        : "Delete memory"}
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => startEditing(memory)}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.delete}
                                      onClick={() =>
                                        setConfirmDeleteId(memory.id)
                                      }
                                    >
                                      Delete
                                    </button>
                                  </>
                                )}
                              </div>
                            ) : null}
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
              </>
            ) : activeTab === "account" ? (
              <div className={styles.settingsScroll}>
                <section className={styles.group} aria-label="Details">
                  <h3 className={styles.sectionTitle}>Details</h3>
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Name</strong>
                      <small>The name associated with your account</small>
                    </div>
                    <button
                      type="button"
                      className={styles.editName}
                      aria-label="Edit name"
                      onClick={() => selectTab("profile")}
                    >
                      {user.name || "Local user"}
                      <Pencil size={13} />
                    </button>
                  </div>
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Email</strong>
                      <small>The email address linked to your account</small>
                    </div>
                    <span className={styles.value}>{user.email}</span>
                  </div>
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Workspace</strong>
                      <small>Where your chats and files are stored</small>
                    </div>
                    <span className={styles.value}>This device</span>
                  </div>
                </section>
                <section
                  className={styles.group}
                  aria-label="Memory and reasoning"
                >
                  <h3 className={styles.sectionTitle}>Preferences</h3>
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Long-term memory</strong>
                      <small>Manage shared memories in Personalization.</small>
                    </div>
                    <button
                      className={styles.editName}
                      aria-label="Manage shared memory"
                      onClick={() => selectTab("personalization")}
                    >
                      {(preferences?.memory ?? sharedMemory) ? "On" : "Off"}
                      <Pencil size={13} />
                    </button>
                  </div>
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Reasoning</strong>
                      <small>
                        The default thinking effort for supported models
                      </small>
                    </div>
                    <select
                      className={styles.pillSelect}
                      aria-label="Reasoning"
                      value={reasoningEffort}
                      disabled={savingReasoning}
                      onChange={(event) =>
                        void saveReasoningEffort(
                          event.target.value as ReasoningEffort,
                        )
                      }
                    >
                      <option value="none">None</option>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </select>
                  </div>
                </section>
                {savingReasoning ? (
                  <p className={styles.settingStatus} role="status">
                    Saving reasoning level…
                  </p>
                ) : null}
                {reasoningError ? (
                  <p className={styles.settingError} role="alert">
                    {reasoningError}
                  </p>
                ) : null}
              </div>
            ) : activeTab === "engine" ? (
              <EnginePanel />
            ) : activeTab === "workspace" ? (
              <AgentPanel />
            ) : activeTab === "schedules" ? (
              <SchedulePanel />
            ) : activeTab === "skills" ? (
              <SkillsPanel />
            ) : activeTab === "connections" ? (
              <ConnectionsPanel />
            ) : activeTab === "appearance" ? (
              <div className={styles.settingsScroll}>
                <section className={styles.group} aria-label="Appearance">
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Theme</strong>
                      <small>Auto follows your device setting.</small>
                    </div>
                    <select
                      className={styles.pillSelect}
                      aria-label="Theme"
                      value={themeMode}
                      onChange={(event) =>
                        onThemeModeChange(event.target.value as ThemeMode)
                      }
                    >
                      <option value="auto">Auto</option>
                      <option value="light">Light</option>
                      <option value="dark">Dark</option>
                    </select>
                  </div>
                </section>
                <section
                  className={styles.group}
                  aria-label="Interactive visuals"
                >
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Intelligent UI</strong>
                      <small>
                        Show interactive charts, maps, calculators and forms in
                        replies when they help.
                      </small>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Intelligent UI"
                      aria-checked={interactiveUi}
                      className={styles.thinkingSwitch}
                      onClick={() => onInteractiveUiChange(!interactiveUi)}
                    />
                  </div>
                </section>
                <section className={styles.group} aria-label="Thinking">
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Show thinking</strong>
                      <small>
                        Expand the work log by default. Click the elapsed time
                        on any reply to show or hide its steps and available
                        reasoning.
                      </small>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Show thinking"
                      aria-checked={showThinking}
                      className={styles.thinkingSwitch}
                      onClick={() => onShowThinkingChange(!showThinking)}
                    />
                  </div>
                </section>
              </div>
            ) : (
              <div className={styles.settingsScroll}>
                <section
                  className={styles.group}
                  aria-label="Conversation data"
                >
                  <div className={styles.row}>
                    <div className={styles.rowText}>
                      <strong>Delete thread</strong>
                      <small>
                        Removes every message, attachment and summary in this
                        thread.
                      </small>
                    </div>
                    <button
                      type="button"
                      className={styles.dangerButton}
                      onClick={onDeleteThread}
                      disabled={!canDeleteThread}
                      title={
                        canDeleteThread
                          ? undefined
                          : "Wait for the current reply to finish."
                      }
                    >
                      Delete
                    </button>
                  </div>
                </section>
              </div>
            )}
          </section>
        </div>
      </div>
    </dialog>
  );
}
