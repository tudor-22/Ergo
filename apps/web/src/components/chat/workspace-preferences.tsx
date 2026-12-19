import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { desktopNotifier, REPLY_SOUND } from "./reply-notifications";
import type { Preferences, Rule } from "./workspace-client";
import styles from "./memory-panel.module.css";

export function PreferencesForm({
  value,
  save,
  section,
}: {
  value: Preferences;
  save?: (patch: Preferences) => Promise<void>;
  section:
    | "notifications"
    | "general"
    | "voice"
    | "personalization"
    | "services"
    | "permissions";
}) {
  const [draft, setDraft] = useState<Preferences>({});
  const [voices, list] = useState<SpeechSynthesisVoice[]>([]);
  const [error, fail] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const rules = draft.rules ?? value.rules ?? [];
  useEffect(() => {
    const speech = window.speechSynthesis;
    if (section !== "voice" || !speech) return;
    const load = () => list(speech.getVoices());
    load();
    speech.addEventListener("voiceschanged", load);
    return () => speech.removeEventListener("voiceschanged", load);
  }, [section]);
  async function update(patch: Preferences) {
    setSaving(true);
    fail("");
    setSaved(false);
    try {
      if (
        patch.notify &&
        !desktopNotifier() &&
        (!("Notification" in window) ||
          (await Notification.requestPermission()) !== "granted")
      ) {
        throw new Error(
          "Allow notifications for Ergo in your browser settings.",
        );
      }
      if (!save) throw new Error("Open a workspace to save preferences.");
      await save(patch);
      if (patch === draft) setSaved(true);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  }
  function edit(patch: Preferences) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setSaved(false);
  }
  function editRule(index: number, part: Partial<Rule>) {
    edit({ rules: rules.map((r, i) => (i === index ? { ...r, ...part } : r)) });
  }
  function toggle(
    key: "notify" | "sound" | "memory" | "contrast" | "reducedMotion",
    title: string,
    note: string,
    defaultValue = false,
  ) {
    const on = value[key] ?? defaultValue;
    return (
      <div className={styles.row}>
        <div className={styles.rowText}>
          <strong>{title}</strong>
          <small>{note}</small>
        </div>
        <button
          type="button"
          role="switch"
          disabled={saving}
          aria-checked={on}
          aria-label={title}
          className={styles.thinkingSwitch}
          onClick={() => void update({ [key]: !on })}
        />
      </div>
    );
  }
  const manual =
    section === "services" ||
    section === "permissions" ||
    section === "personalization" ||
    section === "general";
  return (
    <form
      className={styles.prefsForm}
      onSubmit={(e) => {
        e.preventDefault();
        void update(draft);
      }}
    >
      {section === "notifications" && (
        <>
          {toggle(
            "notify",
            "Background reply notifications",
            "Show a preview of the latest reply when Ergo is in the background. Your device may also show it on the lock screen.",
            !!desktopNotifier(),
          )}
          {toggle(
            "sound",
            "Message sound",
            "Play a sound when a reply finishes.",
            true,
          )}
          <div className={styles.row}>
            <span>Preview sound</span>
            <button
              type="button"
              className={styles.pillButton}
              onClick={() => {
                const player = new Audio(REPLY_SOUND);
                player.volume = 0.5;
                void player
                  .play()
                  .catch(() => fail("Could not play the sound."));
              }}
            >
              Play
            </button>
          </div>
        </>
      )}
      {section === "personalization" && (
        <>
          {toggle(
            "memory",
            "Shared memory",
            "Use saved memories across chats and projects. Temporary chats always stay isolated.",
          )}
          <label>
            Custom instructions
            <textarea
              rows={5}
              maxLength={8000}
              placeholder="How should Ergo respond?"
              value={draft.instructions ?? value.instructions ?? ""}
              onChange={(e) => edit({ instructions: e.target.value })}
            />
          </label>
        </>
      )}
      {section === "general" && (
        <>
          {toggle(
            "reducedMotion",
            "Reduce motion",
            "Minimize animations and transitions.",
          )}
          {toggle(
            "contrast",
            "Increase contrast",
            "Make controls and borders more visible.",
          )}
          <label className={styles.row}>
            Accent color
            <input
              type="color"
              value={draft.accent ?? value.accent ?? "#4785e9"}
              onChange={(e) => edit({ accent: e.target.value })}
            />
          </label>
          <label className={styles.row}>
            Text size · {draft.zoom ?? value.zoom ?? 100}%
            <input
              type="range"
              min={80}
              max={140}
              step={5}
              value={draft.zoom ?? value.zoom ?? 100}
              onChange={(e) => edit({ zoom: Number(e.target.value) })}
            />
          </label>
        </>
      )}
      {section === "voice" && (
        <label className={styles.row}>
          Reading voice
          <select
            className={styles.pillSelect}
            disabled={saving}
            value={value.voice ?? ""}
            onChange={(e) => void update({ voice: e.target.value })}
          >
            <option value="">System default</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.name}>
                {v.name} · {v.lang}
              </option>
            ))}
          </select>
        </label>
      )}
      {section === "services" && (
        <label>
          Image generation endpoint
          <input
            type="url"
            value={draft.imageEndpoint ?? value.imageEndpoint ?? ""}
            placeholder="http://127.0.0.1:7860/sdapi/v1/txt2img"
            onChange={(e) => edit({ imageEndpoint: e.target.value })}
          />
        </label>
      )}
      {section === "permissions" && (
        <>
          <p>
            Pair a tool name with a path or command. Use * for any text. The
            last matching rule applies within your access level.
          </p>
          {rules.map((rule, index) => (
            <div key={index} className={styles.permissionRow}>
              <input
                required
                aria-label="Tool"
                value={rule.action}
                onChange={(e) => editRule(index, { action: e.target.value })}
              />
              <input
                required
                aria-label="Resource"
                value={rule.resource}
                onChange={(e) => editRule(index, { resource: e.target.value })}
              />
              <select
                className={styles.pillSelect}
                aria-label="Decision"
                value={rule.effect}
                onChange={(e) =>
                  editRule(index, { effect: e.target.value as Rule["effect"] })
                }
              >
                {["ask", "deny", "allow"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <button
                type="button"
                aria-label="Remove rule"
                onClick={() =>
                  edit({ rules: rules.filter((_, i) => i !== index) })
                }
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className={styles.pillButton}
            onClick={() =>
              edit({
                rules: [
                  ...rules,
                  { action: "shell", resource: "*", effect: "ask" },
                ],
              })
            }
          >
            <Plus size={16} />
            Add rule
          </button>
        </>
      )}
      {error && (
        <p className={styles.settingError} role="alert">
          {error}
        </p>
      )}
      {manual && Object.keys(draft).length > 0 && (
        <footer>
          <button type="submit" disabled={saving || saved}>
            {saving ? "Saving…" : saved ? "Saved" : "Save changes"}
          </button>
        </footer>
      )}
    </form>
  );
}
