"use client";

import type { AgentLevel, EnginesResponse } from "@ergo/shared";
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CodeXml,
  Folder,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Library,
  LockKeyhole,
  MessageCircle,
  Monitor,
  MousePointer2,
  Plug,
  RefreshCw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  SquareTerminal,
  Unplug,
  X,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ACCESS_LEVELS, FULL_ACCESS_WARNING } from "./access-levels";
import { fetchAgentSettings, saveAgentSettings } from "./agent-client";
import { EngineRow } from "./engine-panel";
import { chooseModel, fetchEngines, selectedModel, shortModelName } from "./engines-client";
import type { Preferences, TourStep } from "./workspace-client";
import css from "./onboarding.module.css";

const sequence: TourStep[] = ["model", "access", "chat", "projects", "browser", "tasks", "start"];
type Tip = [LucideIcon, string, string];
const pages: Record<TourStep, { title: string; intro: string; tips?: Tip[] }> = {
  model: {
    title: "Choose a model",
    intro:
      "Connect a model on this computer or use an online provider. You can change it later in Settings.",
  },
  access: {
    title: "Set your permissions",
    intro:
      "Choose when Ergo should ask before using tools. Fine-tune rules for commands, files and apps in Tool permissions.",
  },
  chat: {
    title: "Bring context into chat",
    intro: "Each chat has its own history. Start with a question, dictate a message or attach a file.",
    tips: [
      [
        Library,
        "Files, voice and history",
        "Use + to attach a file and Library to find it again. Choose a voice in Settings, or use the microphone to dictate. Search with ⌘K or Ctrl+K. Edit a message to branch the conversation.",
      ],
      [
        Sparkles,
        "Interactive replies",
        "Turn on Intelligent UI in Appearance for live charts, sliders and diagrams. Expand Worked for to see tool activity and screenshots. Show thinking expands that log by default.",
      ],
      [
        Bookmark,
        "Memory and temporary chats",
        "Shared memory is off by default. Personalization can enable it across regular chats and projects. Review saved details in Memory. Temporary chats stay out of search and shared memory but use local storage until cleared.",
      ],
    ],
  },
  projects: {
    title: "Work in a project",
    intro: "Choose New project to organize chats, add instructions and link a folder you trust.",
    tips: [
      [
        GitBranch,
        "Direct edits or a worktree",
        "Direct access edits your linked folder. In Changes, create a Git worktree to keep edits separate. It starts from the current commit and leaves uncommitted changes behind. Both modes use your computer permissions.",
      ],
      [
        SquareTerminal,
        "Files, tests and Terminal",
        "Edit files, run tests and inspect diagnostics for supported languages. Ask Ergo to preview HTML or SVG. Save your own changes before switching chats. Terminal commands run under your account.",
      ],
      [
        CodeXml,
        "Review and undo",
        "Choose View changes to inspect a diff. Undo covers checkpointed file edits. Commands, browser actions and changes in other apps may have lasting effects.",
      ],
    ],
  },
  browser: {
    title: "Browse side by side",
    intro:
      "Open a link in chat or choose Browser. Use Ask Ergo to work together on a public site or local preview.",
    tips: [
      [
        Globe,
        "Read pages and research",
        "Ask Ergo to follow links or compare sources. Use /research for a report and check the links in Summary. Page content may reach the selected model. End session closes the browser.",
      ],
      [
        Monitor,
        "Test a website",
        "Compare Fit to panel and Mobile viewport. Capture screenshots and inspect the console, Network, Performance and Lighthouse under Diagnostics. Image analysis needs a vision model.",
      ],
      [
        LockKeyhole,
        "Review before checkout",
        "Specify a product and budget. Enter login and payment details directly on the site. Check the merchant, item, terms and final price before approving a purchase. Verify uncertain outcomes with the store before trying again.",
      ],
    ],
  },
  tasks: {
    title: "Connect your tools",
    intro: "Use @ to point Ergo at an app or file. Type / to find commands for tasks you repeat.",
    tips: [
      [
        MousePointer2,
        "Desktop apps and skills",
        "Allow accessibility access only for apps you want Ergo to operate. Browse skills in Plugins, review their instructions and use /skills to manage them. Commands can also load project templates.",
      ],
      [
        Clock,
        "Schedules and notifications",
        "In Tasks, schedule a prompt and check its first result. Keep Ergo and the model available when it runs. Choose sounds and lock-screen previews in Notifications.",
      ],
      [
        Plug,
        "Services and integrations",
        "Use Connections for messaging services. Configure trusted MCP tool servers under Computer access and inspect Resources. Connect an image service in Image generation. External services receive the requests you send them.",
      ],
    ],
  },
  start: {
    title: "Try a first prompt",
    intro: "Pick a starting point or write your own. You can review the message before you send it.",
    tips: [
      [MessageCircle, "Check the connection", "Reply with just the word Ready. Don’t use any tools."],
      [
        ImageIcon,
        "Make an interactive budget",
        "Create an interactive trip budget with sliders for the number of days, food and transport. Show the total as I adjust them.",
      ],
      [
        Folder,
        "Explore a project",
        "Read the README in my linked project. Explain how to run the tests without running commands or changing files.",
      ],
    ],
  },
};

type DesktopSetup = {
  setupLocalModel?: (progress: (text: string) => void) => Promise<boolean>;
  cancelLocalModel?: () => void;
};
type Source = "local" | "cloud" | "custom";
const sources: [Source, LucideIcon, string, string][] = [
  ["local", Monitor, "On this computer", "Use a running server or set up Ollama"],
  ["cloud", Cloud, "Online provider", "Connect with your own API key"],
  ["custom", Server, "Custom endpoint", "Use an OpenAI-compatible server"],
];

export function Onboarding({
  initial,
  save,
  onLevel,
  finish,
}: {
  initial: TourStep;
  save: (patch: Preferences) => Promise<void>;
  onLevel: (level: AgentLevel) => void;
  finish: (prompt?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(initial);
  const [detail, expand] = useState<number | null>(null);
  const [source, showSource] = useState<Source | null>(null);
  const [provider, setProvider] = useState("");
  const [model, setModel] = useState("");
  const [data, setData] = useState<EnginesResponse | null>(null);
  const [level, setLevel] = useState<AgentLevel>();
  const [confirmFull, setConfirmFull] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");
  const [dismissFailed, setDismissFailed] = useState(false);
  const bridge =
    typeof window === "undefined"
      ? undefined
      : (window as Window & { ergoDesktop?: DesktopSetup }).ergoDesktop;
  const selected = selectedModel(data);
  const candidates = data?.engines.filter((e) => e.kind === source) ?? [];
  const engine =
    candidates.find((e) => e.id === provider) ??
    candidates.find((e) => e.id === selected?.engine.id) ??
    candidates.find((e) => e.status === "ready") ??
    candidates[0];
  const chosen =
    engine?.models.find((m) => m.name === model) ??
    engine?.models.find((m) => m.name === selected?.model.name) ??
    engine?.models[0];
  const page = pages[step];
  const index = sequence.indexOf(step);
  const last = step === "start";

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector("h2")?.focus();
    return () => el.close();
  }, []);
  useEffect(() => {
    let active = true;
    void fetchAgentSettings().then((value) => {
      if (active && value) setLevel(value.level);
    });
    return () => {
      active = false;
    };
  }, []);
  const probe = useRef(0);
  async function refresh() {
    const id = ++probe.current;
    setLoading(true);
    const result = await fetchEngines(true);
    if (id !== probe.current) return;
    setLoading(false);
    setData(result);
    if (!result) setError("Couldn’t reach Ergo’s model service. Check your connection and try again.");
    else setError("");
  }
  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) void refresh();
    });
    return () => {
      mounted = false;
    };
  }, []);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [source, step, confirmFull]);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setDismissFailed(false);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Please try again.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }
  async function move(to: TourStep | "done", prompt?: string) {
    try {
      await save({ onboarding: to });
    } catch (e) {
      if (to === "done") setDismissFailed(true);
      throw e;
    }
    if (to === "done") {
      finish(prompt);
      return;
    }
    setStep(to);
    expand(null);
    showSource(null);
    setConfirmFull(false);
  }
  function exit() {
    if (busy) return;
    if (dismissFailed) {
      finish();
      return;
    }
    void run(() => move("done"));
  }
  function back() {
    if (busy) return;
    setError("");
    setDismissFailed(false);
    if (confirmFull) setConfirmFull(false);
    else if (source) showSource(null);
    else if (index > 0) void run(() => move(sequence[index - 1]));
    else exit();
  }
  async function applyAccess(value: AgentLevel) {
    const result = await saveAgentSettings({ level: value });
    if (!result.ok) throw new Error(result.error);
    setLevel(result.settings.level);
    onLevel(result.settings.level);
    setConfirmFull(false);
  }
  function next() {
    void run(async () => {
      if (confirmFull) return applyAccess("full");
      if (source) {
        if (!engine || !chosen) throw new Error("Connect a model first or go back to skip setup.");
        const result = await chooseModel(engine.id, chosen.name, true);
        if (result?.selected?.engine !== engine.id || result.selected.model !== chosen.name)
          throw new Error("Model unavailable. Refresh and choose a connected model.");
        setData(result);
      }
      await move(
        sequence[index + 1] ?? "done",
        last && detail !== null ? page.tips?.[detail][2] : undefined,
      );
    });
  }
  function install() {
    void run(async () => {
      setProgress("Waiting for confirmation…");
      if (await bridge?.setupLocalModel?.(setProgress)) {
        setProvider("ollama");
        setModel("");
        await refresh();
      }
    });
  }
  const heading = confirmFull
    ? "Allow full access?"
    : source
      ? sources.find((s) => s[0] === source)?.[2]
      : page.title;
  return (
    <dialog
      ref={dialog}
      className={css.dialog}
      aria-labelledby="tour-title"
      onCancel={(e) => {
        e.preventDefault();
        if (source || confirmFull) back();
        else exit();
      }}
      onKeyDown={(e) => {
        if (e.defaultPrevented || busy || e.metaKey || e.ctrlKey || e.altKey || source || confirmFull)
          return;
        if (e.key === "ArrowLeft" && index) {
          e.preventDefault();
          back();
        }
        if (e.key === "ArrowRight" && !last) {
          e.preventDefault();
          next();
        }
      }}
    >
      <div className={css.layout}>
        <div className={css.art} aria-hidden="true">
          <Image
            key={step}
            src={"/media/onboarding/" + step + ".jpg"}
            alt=""
            fill
            unoptimized
            loading="eager"
          />
        </div>
        <div className={css.panel}>
          <header>
            <div className={css.brand}>
              <span />
              Ergo
            </div>
            <button type="button" aria-label="Close tour" disabled={busy} onClick={exit}>
              <X size={18} />
            </button>
          </header>
          <div ref={scroll} className={css.body}>
            <h2 tabIndex={-1} id="tour-title" aria-live="polite">
              {heading}
            </h2>
            <p>
              {confirmFull
                ? FULL_ACCESS_WARNING
                : source === "local"
                  ? "Start a local server, then refresh to discover its models. No hosted API key is needed."
                  : source
                    ? "Check the address before saving a key. This provider receives your prompts and may charge for use."
                    : page.intro}
            </p>
            {step === "model" && !source && (
              <>
                {sources.map(([kind, Icon, label, hint]) => (
                  <button
                    className={css.row}
                    disabled={busy}
                    key={kind}
                    onClick={() => {
                      setProvider("");
                      setModel("");
                      showSource(kind);
                    }}
                  >
                    <Icon />
                    <span>
                      {label}
                      <small>
                        {kind === "local" && !bridge?.setupLocalModel
                          ? "Ollama, LM Studio and other servers"
                          : hint}
                      </small>
                    </span>
                    <ChevronRight />
                  </button>
                ))}
                <div className={css.status} role="status">
                  {loading ? (
                    "Checking for models…"
                  ) : selected ? (
                    <>
                      Current model · {shortModelName(selected.model.name)}
                    </>
                  ) : (
                    "You can also connect later in Settings."
                  )}
                </div>
              </>
            )}
            {source && (
              <>
                <div className={css.select}>
                  <select
                    aria-label="Provider"
                    disabled={busy || loading || !engine}
                    value={engine?.id ?? ""}
                    onChange={(e) => {
                      setProvider(e.target.value);
                      setModel("");
                      setError("");
                    }}
                  >
                    {!engine && (
                      <option value="">{loading ? "Checking providers…" : "No providers available"}</option>
                    )}
                    {candidates.map((e) => (
                      <option value={e.id} key={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                  <button
                    aria-label="Refresh models"
                    disabled={busy || loading}
                    onClick={() => void refresh()}
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>
                {engine && (
                  <>
                    <div className={css.provider}>
                      <EngineRow
                        key={engine.id}
                        engine={engine}
                        initiallyOpen={source !== "local" && engine.status !== "ready"}
                        onSaved={(result) => {
                          setData(result);
                          setModel("");
                          setError("");
                        }}
                      />
                    </div>
                    {engine.status === "ready" && chosen ? (
                      <label className={css.label}>
                        Default model
                        <select
                          aria-label="Default model"
                          disabled={busy || loading}
                          value={chosen.name}
                          onChange={(e) => setModel(e.target.value)}
                        >
                          {engine.models.map((m) => (
                            <option key={m.name} value={m.name}>
                              {shortModelName(m.name)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      source === "local" && (
                        <p className={css.note}>
                          {engine.id === "inkling"
                            ? "If you have the deepseek launcher, run it in Terminal and leave it open. The default address is 127.0.0.1:8011/v1."
                            : engine.status === "no-models"
                              ? "Load a chat model, then refresh."
                              : "Start " + engine.name + " or choose Set up to check its address."}
                        </p>
                      )
                    )}
                    {engine.id === "ollama" &&
                      bridge?.setupLocalModel &&
                      engine.status !== "ready" &&
                      !progress && (
                        <button className={css.setup} disabled={busy || loading} onClick={install}>
                          Set up Ollama and starter models
                        </button>
                      )}
                  </>
                )}
                {progress && (
                  <div className={css.status} role="status">
                    {progress}
                    <button onClick={() => bridge?.cancelLocalModel?.()}>Cancel</button>
                  </div>
                )}
              </>
            )}
            {step === "access" &&
              !confirmFull &&
              ACCESS_LEVELS.map(({ value, label }, i) => {
                const Icon = [ShieldCheck, SlidersHorizontal, Unplug][i];
                return (
                  <button
                    className={css.row}
                    key={value}
                    aria-pressed={level === value}
                    disabled={busy}
                    onClick={() => {
                      if (level === value) return;
                      if (value === "full") setConfirmFull(true);
                      else void run(() => applyAccess(value));
                    }}
                  >
                    <Icon />
                    <span>
                      {label}
                      <small>
                        {
                          [
                            "Review changes and commands first.",
                            "Allow routine actions. Ask for riskier ones.",
                            "Run commands and edit files across your account.",
                          ][i]
                        }
                      </small>
                    </span>
                    {level === value && <Check />}
                  </button>
                );
              })}
            {page.tips?.map(([Icon, label, text], i) => (
              <div key={label}>
                <button
                  className={css.row}
                  disabled={busy}
                  aria-expanded={detail === i}
                  onClick={() => expand(detail === i ? null : i)}
                >
                  <Icon />
                  <span>{label}</span>
                  {detail === i && last ? (
                    <Check />
                  ) : (
                    <ChevronRight className={detail === i ? css.flip : ""} />
                  )}
                </button>
                {detail === i && <p className={css.tip}>{text}</p>}
              </div>
            ))}
            {error && (
              <p className={css.error} role="alert">
                {error}
              </p>
            )}
          </div>
          <footer>
            <button className={css.back} disabled={busy} onClick={back}>
              {source || index > 0 ? (
                <>
                  <ChevronLeft size={16} />
                  Back
                </>
              ) : (
                "Skip tour"
              )}
            </button>
            <button
              className={css.next}
              disabled={busy || (!!source && (!chosen || loading || engine?.status !== "ready"))}
              onClick={next}
            >
              {confirmFull
                ? "Enable full access"
                : source
                  ? "Use model"
                  : last
                    ? detail !== null
                      ? "Insert prompt"
                      : "Open chat"
                    : step === "model" && !selected
                      ? "Set up later"
                      : "Continue"}{" "}
              <ArrowRight size={16} />
            </button>
          </footer>
        </div>
      </div>
    </dialog>
  );
}
