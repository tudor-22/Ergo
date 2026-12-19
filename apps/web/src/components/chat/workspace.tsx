"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Download,
  Ellipsis,
  Folder,
  FolderOpen,
  PanelLeft,
  PanelRight,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { Archive, BookOpen, Calendar, FileText, FolderPlus, Library, Globe, Pin, Search, Settings, CircleHelp, SquarePen, Trash2, Link2, Terminal, GitBranch, FileText as Files, Plug, SlidersHorizontal, Bell, UserRound } from "./menu-symbols";
import {
  ChatStage,
  type ChatControls,
  type ChatStageProps,
} from "./chat-stage";
import type { SettingsTab } from "./memory-panel";
import {
  request,
  download,
  type Chat,
  type Catalog,
  type Payload,
  type Preferences,
  type Project,
} from "./workspace-client";
import { followWebLink } from "./web-links";
import { BrowserPanel } from "./browser-panel";
import { Workbench, type Tab } from "./workbench";
import type { Profile } from "./profile-panel";
import "./workspace.css";

function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={title === "Settings" ? "ew-dialog ew-user-menu" : "ew-dialog"}
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>
        {title !== "Settings" && <header>
          <h2>{title}</h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>}
        {children}
      </div>
    </dialog>
  );
}
type View =
  | "Search chats"
  | "Library"
  | "Settings"
  | "New project"
  | "Project settings"
  | "Chat options"
  | "Delete chat"
  | "Remove project"
  | "Plugins";

export function Workspace(props: ChatStageProps) {
  const [data, setData] = useState<Catalog>({
    chats: [],
    projects: [],
    files: [],
    prefs: {},
  });
  const [id, select] = useState("");
  const [temporary, setTemp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [drawer, toggle] = useState<boolean | null>(null);
  const [folded, fold] = useState<string[]>([]);
  const [tab, panel] = useState<Tab | null>(null);
  const [destination, navigate] = useState<string | null>(null);
  function openWebLink(url: string) {
    navigate(url);
    panel("Browser");
    if (window.innerWidth <= 800) toggle(false);
  }
  const showPreview = useCallback(()=>{ if(window.innerWidth > 1100) panel(current=>current??"Browser"); },[]);
  const [links, sources] = useState<string[]>([]);
  const [view, modal] = useState<View | null>(null);
  const [target, setTarget] = useState<Chat>();
  const [folder, setFolder] = useState<Project>();
  const [query, search] = useState("");
  const [matches, found] = useState<Chat[]>([]);
  const results = query ? matches : data.chats;
  const [filter, scope] = useState("All");
  const chooseFolder =
    typeof window !== "undefined"
      ? (
          window as Window & {
            ergoDesktop?: { chooseFolder?: () => Promise<string | null> };
          }
        ).ergoDesktop?.chooseFolder
      : undefined;
  const controls = useRef<ChatControls>(null);
  const pending = useRef<{ text: string; run?: boolean } | null>(null);
  const started = useRef(false);
  const changing = useRef(false);
  const { projects, chats, prefs, files } = data;
  const [profile, setProfile] = useState<Profile>(props.user);
  const user = { ...props.user, ...profile };
  const identity = <>
    <span className="ew-avatar" aria-hidden="true">
      {user.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" src={user.image} />
      ) : (user.name || user.email).charAt(0).toUpperCase()}
    </span>
    <span className="ew-identity">{user.name || "Local profile"}<small>Local workspace</small></span>
  </>;
  const savePreferences = useCallback(async (patch: Preferences) => {
    await request({action: "preferences", prefs: patch});
    setData(prev => ({...prev, prefs: {...prev.prefs, ...patch}}));
  }, []);
  const chat = chats.find((c) => c.id === id);
  const project = projects.find((p) => p.id === chat?.project);
  const refresh = useCallback(async () => {
    const value = await request<Catalog>();
    setData(value);
    return value;
  }, []);
  function report(e: unknown) {
    fail(e instanceof Error ? e.message : String(e));
  }
  function close() {
    modal(null);
    fail("");
  }
  function open(value: View) {
    fail("");
    search("");
    scope("All");
    modal(value);
  }
  function settingsPage(key: SettingsTab) {
    close();
    controls.current?.settings(key);
  }
  const activity = useCallback((value: boolean) => setBusy(value), []);
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) {
      void refresh().catch(report);
    }
    wasBusy.current = busy;
  }, [busy, refresh]);
  useEffect(() => {
    if (!id) return;
    if (!temporary) localStorage.setItem("ergo.chat", id);
    if (pending.current) {
      const { text, run } = pending.current;
      pending.current = null;
      controls.current?.draft(text, run);
    }
    return () => window.speechSynthesis?.cancel();
  }, [id, temporary]);
  useEffect(() => {
    if (!temporary || !id) return;
    const clear = () => {
      navigator.sendBeacon(
        "/api/workspace",
        new Blob([JSON.stringify({ action: "delete", id })], {
          type: "application/json",
        }),
      );
    };
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, [id, temporary]);
  async function choose(next: string, temp = false) {
    if (busy) {
      fail("Stop the reply before switching chats.");
      return;
    }
    if (temporary && id !== next) await request({ action: "delete", id });
    close();
    setTemp(temp);
    select(next);
    if (id !== next) {
      panel(null);
      navigate(null);
      sources([]);
    }
    if (window.innerWidth <= 800) toggle(false);
  }
  async function change(payload: Payload, go = false) {
    if (changing.current) return;
    if (busy && payload.action !== "preferences") {
      fail("Stop the reply before changing conversations.");
      return;
    }
    changing.current = true;
    try {
      const result = await request<{ id: string }>(payload);
      const snapshot = await refresh();
      if (go) await choose(result.id, !!payload.temporary);
      else if (payload.action === "save") await choose(id);
      else if (
        payload.id === id &&
        ["archive", "delete"].includes(String(payload.action))
      ) {
        const next = snapshot.chats.find((c) => !c.archived);
        if (next) await choose(next.id);
        else {
          const first = await request<{ id: string }>({ action: "create" });
          await refresh();
          await choose(first.id);
        }
      } else close();
    } catch (e) {
      pending.current = null;
      report(e);
    } finally {
      changing.current = false;
    }
  }
  function create(project?: string, temporary = false) {
    return change({ action: "create", project, temporary }, true);
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    queueMicrotask(() =>
      toggle(innerWidth > 800 && localStorage.getItem("ergo.rail") !== "hide"),
    );
    void refresh()
      .then((snapshot) => {
        const last = localStorage.getItem("ergo.chat");
        const chat =
          snapshot.chats.find((c) => c.id === last && !c.archived) ??
          snapshot.chats.find((c) => !c.archived);
        if (chat) select(chat.id);
        else
          void request<{ id: string }>({ action: "create" })
            .then(async (first) => {
              await refresh();
              select(first.id);
            })
            .catch(report);
      })
      .catch(report);
  }, [refresh]);
  useEffect(() => {
    if (view !== "Search chats") return;
    const controller = new AbortController();
    if (!query) return;
    const timer = setTimeout(
      () =>
        void request<Catalog>(
          undefined,
          "?q=" + encodeURIComponent(query),
          controller.signal,
        )
          .then((d) => found(d.chats))
          .catch((e) => {
            if (!controller.signal.aborted) report(e);
          }),
      180,
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [view, query, chats]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (view || document.querySelector("dialog[open]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open("Search chats");
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "o"
      ) {
        e.preventDefault();
        void create();
      }
      if (e.key === "Escape" && tab) panel(null);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function exportChat(c: Chat) {
    try {
      const res = await fetch("/api/thread?chat=" + c.id);
      if (!res.ok) throw Error("Could not export chat");
      const { messages } = await res.json();
      download(c.title + ".json", {
        version: 1,
        title: c.title,
        messages: messages.map(
          ({ role, content }: { role: string; content: string }) => ({
            role,
            content,
          }),
        ),
      });
    } catch (e) {
      report(e);
    }
  }
  const editProject = (p?: Project) => {
    setFolder(p);
    open(p ? "Project settings" : "New project");
  };
  function row(c: Chat) {
    return (
      <div key={c.id} className="ew-row" data-active={c.id === id}>
        <button title={c.title} onClick={() => void choose(c.id).catch(report)}>
          {c.pinned && <Pin />}
          {c.archived && <Archive />}
          <span>{c.title}</span>
        </button>
        <button
          aria-label={"Options for " + c.title}
          onClick={() => {
            setTarget(c);
            open("Chat options");
          }}
        >
          <Ellipsis />
        </button>
      </div>
    );
  }
  const warning = error && (
    <div className="ew-error" role="alert">
      {error}
      <button
        onClick={() => {
          if (!id) location.reload();
          else fail("");
        }}
      >
        {id ? "Dismiss" : "Retry"}
      </button>
    </div>
  );
  const sidebarButton = (
    <button
      title="Toggle sidebar"
      aria-label="Toggle sidebar"
      onClick={() => {
        toggle(!drawer);
        if (innerWidth > 800)
          localStorage.setItem("ergo.rail", drawer ? "hide" : "show");
      }}
    >
      <PanelLeft />
    </button>
  );
  const tools = [
    ["Files", Files],
    ["Changes", GitBranch],
    ["Terminal", Terminal],
    ["Browser", Globe],
    ["Summary", PanelRight],
  ] as const;
  const recent = chats.filter((c) => !c.project && !c.archived);
  return (
    <div
      className="ew"
      onClick={event => followWebLink(event, openWebLink)}
      onAuxClick={event => followWebLink(event, openWebLink)}
      data-rail={!!drawer}
      data-motion={prefs.reducedMotion}
      data-contrast={prefs.contrast}
      style={
        {
          "--ew-accent": prefs.accent || "#4785e9",
          "--ew-size": (prefs.zoom ?? 100) / 100,
        } as CSSProperties
      }
    >
      {drawer && (
        <>
          <button
            aria-label="Close navigation"
            className="ew-shade"
            onClick={() => toggle(false)}
          />
          <aside className="ew-nav" aria-label="Workspace">
            <header>
              <span className="ew-brand" role="img" aria-label="Ergo" />
              Ergo
              <div />
              {sidebarButton}
            </header>
            <button onClick={() => void create()}>
              <SquarePen />
              New chat
            </button>
            <button onClick={() => open("Search chats")}>
              <Search />
              Search chats<kbd>⌘ K</kbd>
            </button>
            <button onClick={() => open("Library")}>
              <Library />
              Library
            </button>
            <button onClick={() => open("Plugins")}>
              <Plug />
              Plugins
            </button>
            <button onClick={() => settingsPage("schedules")}>
              <Calendar />
              Tasks
            </button>
            <section>
              <div className="ew-label">
                Projects
                <button
                  title="New project"
                  aria-label="New project"
                  onClick={() => editProject()}
                >
                  <FolderPlus />
                </button>
              </div>
              {!projects.length && (
                <button onClick={() => editProject()}>
                  <Plus />
                  New project
                </button>
              )}
              {projects.map((p) => {
                const hidden = folded.includes(p.id);
                return (
                  <div key={p.id}>
                    <div className="ew-row ew-project">
                      <button
                        aria-expanded={!hidden}
                        onClick={() =>
                          fold(
                            hidden
                              ? folded.filter((k) => k !== p.id)
                              : [...folded, p.id],
                          )
                        }
                      >
                        {hidden ? <Folder /> : <FolderOpen />}
                        <span>{p.name}</span>
                      </button>
                      <button
                        title="New project chat"
                        aria-label={"New chat in " + p.name}
                        onClick={() => {
                          fold(folded.filter((k) => k !== p.id));
                          void create(p.id);
                        }}
                      >
                        <Plus />
                      </button>
                      <button
                        title="Project settings"
                        aria-label={"Edit " + p.name}
                        onClick={() => editProject(p)}
                      >
                        <Ellipsis />
                      </button>
                    </div>
                    <div className="ew-nested">
                      {!hidden &&
                        chats
                          .filter((c) => c.project === p.id && !c.archived)
                          .map(row)}
                    </div>
                  </div>
                );
              })}
              <div className="ew-label">
                Chats
                <button
                  title="Archive"
                  aria-label="Archive"
                  onClick={() => {
                    open("Search chats");
                    scope("Archived");
                  }}
                >
                  <Archive />
                </button>
              </div>
              {recent.map(row)}
            </section>
            <button className="ew-account" aria-haspopup="dialog" aria-expanded={view==="Settings"} onClick={() => open("Settings")}>
              {identity}
              <ChevronDown />
            </button>
          </aside>
        </>
      )}
      <div className="ew-center">
        <header className="ew-top">
          {!drawer && sidebarButton}
          {project && (
            <button onClick={() => editProject(project)}>
              <Folder />
              {project.name}
            </button>
          )}
          {project && <ChevronRight />}
          <button
            className="ew-title"
            onClick={() => {
              if (chat) {
                setTarget(chat);
                open("Chat options");
              } else if (temporary) void change({ action: "save", id });
            }}
          >
            <span>
              {temporary ? "Save temporary chat" : chat?.title || "Ergo"}
            </span>
            <ChevronDown />
          </button>
          <div />
          {!temporary && (
            <button
              aria-label="Temporary chat"
              title="Temporary chat"
              onClick={() => void create(undefined, true)}
            >
              <CircleDashed />
            </button>
          )}
          {tools.map(
            ([key, Icon]) =>
              (project?.root || key === "Summary" || key === "Browser") && (
                <button
                  key={key}
                  title={key}
                  aria-label={key}
                  aria-pressed={tab === key}
                  onClick={() => panel(tab === key ? null : key)}
                >
                  <Icon />
                </button>
              ),
          )}
        </header>
        {!view && warning}
        {id ? (
          <ChatStage
            {...props}
            key={id}
            controls={controls}
            chatId={id}
            onSources={sources}
            onPreview={showPreview}
            onActivity={activity}
            temporary={temporary}
            voice={prefs.voice}
            user={user}
            onProfileChange={setProfile}
            preferences={prefs}
            savePreferences={savePreferences}
            sharedMemory={prefs.memory && !temporary}
            initialThinking={prefs.showThinking}
            onThinkingPreference={(showThinking)=>void savePreferences({showThinking}).catch(report)}
            projectName={project?.name}
            onLibrary={() => open("Library")}
            onFork={(message, text, retry) => {
              if (text !== undefined) pending.current = { text, run: retry };
              void change(
                {
                  action: text === undefined ? "branch" : "revise",
                  id,
                  message,
                },
                true,
              );
            }}
          />
        ) : (
          <p role="status">Opening workspace…</p>
        )}
      </div>
      {tab === "Browser" && id && <BrowserPanel key={id} id={id} destination={destination} onConsumed={navigate} close={() => panel(null)} ask={() => {
        if (window.innerWidth <= 1100) panel(null);
        controls.current?.askBrowser();
      }}/>}
      {tab && tab !== "Browser" && id && (
        <Workbench
          key={id}
          id={id}
          chat={chat}
          project={project}
          files={files.filter((f) => f.chat === id)}
          links={links}
          tab={tab}
          panel={panel}
          refresh={refresh}
          draft={(text) => {
            controls.current?.draft(text);
            panel(null);
          }}
          busy={busy}
          configure={() => editProject(project)}
        />
      )}
      {view && (
        <Dialog key={view} close={close} title={view}>
          {warning}
          {view === "Settings" && (
            <>
              <button onClick={() => settingsPage("account")}>{identity}<ChevronRight /></button>
              <hr />
              <button onClick={() => settingsPage("personalization")}><SlidersHorizontal />Personalization</button>
              <button onClick={() => settingsPage("profile")}><UserRound />Profile</button>
              <button onClick={() => settingsPage("notifications")}><Bell />Notifications</button>
              <button onClick={() => settingsPage("account")}><Settings />Settings</button>
              <hr />
              <button onClick={() => settingsPage("help")}><CircleHelp />Help<ChevronRight /></button>
            </>
          )}
          {view === "Plugins" && (
            <>
              <button onClick={() => settingsPage("skills")}>
                <BookOpen />
                Browse and manage skills
                <ChevronRight />
              </button>
              <button onClick={() => settingsPage("connections")}>
                <Plug />
                Apps and connected services
                <ChevronRight />
              </button>
              <button onClick={() => settingsPage("workspace")}>
                <Terminal />
                MCP servers
                <ChevronRight />
              </button>
              <button
                onClick={() => {
                  close();
                  panel("Resources");
                }}
              >
                <Link2 />
                Browse MCP resources
                <ChevronRight />
              </button>
            </>
          )}
          {view === "Search chats" && (
            <>
              <input
                autoFocus
                placeholder="Search titles and messages"
                aria-label="Search chats"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <nav>
                {["All", "Pinned", "Archived"].map((key) => (
                  <button
                    key={key}
                    aria-pressed={filter === key}
                    onClick={() => scope(key)}
                  >
                    {key}
                  </button>
                ))}
              </nav>
              {results
                .filter((c) =>
                  filter === "Archived"
                    ? c.archived
                    : !c.archived && (filter === "All" || c.pinned),
                )
                .map(row)}
              {!results.some((c) =>
                filter === "Archived"
                  ? c.archived
                  : !c.archived && (filter === "All" || c.pinned),
              ) && <p>No matching chats</p>}
              <label className="ew-import">
                <Upload />
                Import chat JSON
                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    try {
                      const f = e.target.files?.[0];
                      if (f)
                        await change(
                          {
                            action: "import",
                            data: JSON.parse(await f.text()),
                          },
                          true,
                        );
                    } catch (e) {
                      report(e);
                    }
                  }}
                />
              </label>
            </>
          )}
          {view === "Library" && (
            <>
              <input
                autoFocus
                placeholder="Search files"
                aria-label="Search files"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {!files.length && (
                <p>Attach a document or image to a chat to find it here.</p>
              )}
              {files
                .filter((f) =>
                  f.filename.toLowerCase().includes(query.toLowerCase()),
                )
                .map((f) => (
                  <div className="ew-row" key={f.id}>
                    <button onClick={() => void choose(f.chat).catch(report)}>
                      <FileText />
                      <span>{f.filename}</span>
                    </button>
                    <a
                      download={f.filename}
                      aria-label="Download file"
                      href={"/api/attachments/" + f.id}
                    >
                      <Download />
                    </a>
                  </div>
                ))}
            </>
          )}
          {(view === "New project" || view === "Project settings") && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const fields = Object.fromEntries(
                  new FormData(e.currentTarget),
                );
                if (folder)
                  void change({ action: "project", id: folder.id, ...fields });
                else
                  try {
                    const p = await request<{ id: string }>({
                      action: "project",
                      ...fields,
                    });
                    await create(p.id);
                  } catch (e) {
                    report(e);
                  }
              }}
            >
              <label>
                Name
                <input
                  required
                  maxLength={200}
                  autoFocus
                  name="name"
                  defaultValue={folder?.name}
                />
              </label>
              <label>
                Local folder · optional
                <input
                  name="root"
                  defaultValue={folder?.root}
                  placeholder="/Users/you/projects/example"
                />
              </label>
              {chooseFolder && (
                <button
                  type="button"
                  onClick={async (e) => {
                    const root = e.currentTarget.form?.elements.namedItem(
                      "root",
                    ) as HTMLInputElement;
                    const folder = await chooseFolder();
                    if (folder && root) root.value = folder;
                  }}
                >
                  <FolderOpen />
                  Choose folder
                </button>
              )}
              <p>
                Only link trusted projects. Ergo reads project instructions and
                commands from this folder. Choose a Git worktree in Changes.
              </p>
              <label>
                Project instructions
                <textarea
                  rows={4}
                  maxLength={8000}
                  name="instructions"
                  defaultValue={folder?.instructions}
                />
              </label>
              <footer>
                {folder && (
                  <button type="button" onClick={() => open("Remove project")}>
                    Remove project
                  </button>
                )}
                <button className="ew-primary">
                  {folder ? "Save" : "Create project"}
                </button>
              </footer>
            </form>
          )}
          {view === "Chat options" && target && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void change({
                    action: "rename",
                    id: target.id,
                    name: new FormData(e.currentTarget).get("name"),
                  });
                }}
              >
                <nav>
                  <input
                    name="name"
                    required
                    maxLength={200}
                    defaultValue={target.title}
                    aria-label="Chat title"
                  />
                  <button>Rename</button>
                </nav>
              </form>
              <label>
                Project
                <select
                  value={target.project || ""}
                  onChange={(e) =>
                    void change({
                      action: "move",
                      id: target.id,
                      project: e.target.value || null,
                    })
                  }
                >
                  <option value="">Outside projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => void change({ action: "pin", id: target.id })}
              >
                <Pin />
                {target.pinned ? "Unpin" : "Pin"}
              </button>
              <button
                onClick={() =>
                  void change({ action: "archive", id: target.id })
                }
              >
                <Archive />
                {target.archived ? "Restore" : "Archive"}
              </button>
              <button onClick={() => void exportChat(target)}>
                <Download />
                Export text as JSON
              </button>
              <button onClick={() => open("Delete chat")}>
                <Trash2 />
                Delete chat
              </button>
            </>
          )}
          {view === "Delete chat" && target && (
            <>
              <p>
                Delete “{target.title}” and its attachments? This cannot be
                undone.
              </p>
              <footer>
                <button onClick={close}>Cancel</button>
                <button
                  className="ew-danger"
                  onClick={() =>
                    void change({ action: "delete", id: target.id })
                  }
                >
                  Delete
                </button>
              </footer>
            </>
          )}
          {view === "Remove project" && folder && (
            <>
              <p>
                Move these chats outside the project? Local files and Git
                worktrees will stay on disk.
              </p>
              <footer>
                <button onClick={close}>Cancel</button>
                <button
                  className="ew-danger"
                  onClick={() =>
                    void change({ action: "removeProject", id: folder.id })
                  }
                >
                  Remove
                </button>
              </footer>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
