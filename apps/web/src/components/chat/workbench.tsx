"use client";
import { WebPreview, webPage } from "./web-preview";
import { useEffect, useRef, useState } from "react";
import {
  X,
  FileText,
  Folder,
  ChevronLeft,
  RefreshCw,
  ArrowUpRight,
  Square,
  GitBranch,
} from "lucide-react";
import "@xterm/xterm/css/xterm.css";
import {
  work,
  type Catalog,
  type Project,
  type Chat,
} from "./workspace-client";
export type Tab =
  | "Browser"
  | "Files"
  | "Changes"
  | "Terminal"
  | "Summary"
  | "Commands"
  | "Resources";
type FileEntry = { name: string; dir: boolean };
type Document = {
  path: string;
  text: string;
  revision: string;
  diagnostics?: string;
  original: string;
};
type Config = {
  commands: Record<string, string>;
  warnings: string[];
  instructions: string;
};
type Props = {
  id: string;
  chat?: Chat;
  project?: Project;
  tab: Tab;
  panel: (value: Tab | null) => void;
  links: string[];
  files: Catalog["files"];
  refresh: () => Promise<Catalog>;
  draft: (text: string) => void;
  busy: boolean;
  configure: () => void;
};
function ConsoleView({ id }: { id: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [message, set] = useState("");
  const stopped = useRef(false);
  const [attempt, restart] = useState(0);
  useEffect(() => {
    stopped.current = false;
    let disposed = false,
      cleanup = () => {};
    async function start() {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import("@xterm/xterm"),
        import("@xterm/addon-fit"),
      ]);
      if (disposed || !host.current) return;
      const term = new Terminal({
        cursorBlink: true,
        fontSize: 13,
        theme: { background: "#181818" },
      });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(host.current);
      const observer = new ResizeObserver(() => fit.fit());
      observer.observe(host.current);
      fit.fit();
      term.focus();
      cleanup = () => {
        observer.disconnect();
        term.dispose();
      };
      let offset = 0,
        input = "";
      term.onData((data) => {
        input += data;
      });
      while (!disposed && !stopped.current) {
        const text = input;
        input = "";
        const resp = await work<{
          text: string;
          closed: boolean;
          offset: number;
        }>(id, text ? "input" : "terminal", {
          text,
          offset,
          cols: Math.max(10, Math.min(term.cols, 500)),
          rows: Math.max(2, Math.min(term.rows, 300)),
        });
        if (disposed || stopped.current) return;
        offset = resp.offset;
        if (resp.text) term.write(resp.text);
        if (resp.closed) {
          set("Terminal closed");
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, document.hidden ? 1000 : 90),
        );
      }
    }
    void start().catch((e) => {
      if (!disposed) set(e.message);
    });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [attempt, id]);
  return (
    <>
      <div className="ew-console" ref={host} />
      <footer>
        {message}
        <button
          onClick={async () => {
            try {
              stopped.current = true;
              await work(id, "stop");
              if (message) {
                set("");
                restart(attempt + 1);
              } else set("Terminal stopped");
            } catch (e) {
              set(String(e));
            }
          }}
        >
          <Square />
          {message ? "Restart" : "Stop terminal"}
        </button>
      </footer>
    </>
  );
}
export function Workbench({
  id,
  chat,
  project,
  tab,
  panel,
  links,
  files,
  refresh,
  draft,
  busy,
  configure,
}: Props) {
  const [path, into] = useState("");
  const [entries, list] = useState<FileEntry[]>([]);
  const [doc, edit] = useState<Document>();
  const [diff, changes] = useState("");
  const [config, load] = useState<Config>();
  const [error, fail] = useState("");
  const [loading, wait] = useState(false);
  const [nonce, update] = useState(0);
  const [previewing, preview] = useState(false);
  const [resource, show] = useState("");
  const root = chat?.checkout || project?.root;
  const dirty = doc && doc.original !== doc.text;
  const coding = ["Files", "Changes", "Commands", "Terminal"] as Tab[];
  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (live) fail("");
    });
    if (root) {
      const action =
        tab === "Files"
          ? work<{ files: FileEntry[] }>(id, "tree", {
              path: path || ".",
            }).then((v) => {
              if (live) list(v.files);
            })
          : tab === "Changes"
            ? work<{ text: string }>(id, "git").then((v) => {
                if (live) changes(v.text);
              })
            : tab === "Commands"
              ? work<Config>(id, "config").then((v) => {
                  if (live) load(v);
                })
              : null;
      void action?.catch((e) => {
        if (live) fail(e.message);
      });
    }
    return () => {
      live = false;
    };
  }, [id, path, root, tab, nonce]);
  async function run(fn: () => Promise<void>) {
    wait(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <aside className="ew-panel" aria-label="Context panel">
      <header>
        <select
          aria-label="Workspace panel"
          value={tab}
          onChange={(e) => panel(e.target.value as Tab)}
        >
          {["Summary", ...coding, "Browser", "Resources"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <div />
        <button
          aria-label="Refresh"
          onClick={() => {
            update(nonce + 1);
            void refresh().catch((e) => fail(String(e)));
          }}
        >
          <RefreshCw />
        </button>
        <button aria-label="Close panel" onClick={() => panel(null)}>
          <X />
        </button>
      </header>
      {error && (
        <p role="alert" className="ew-error">
          {error}
        </p>
      )}
      {loading && <progress />}
      {tab === "Summary" && (
        <>
          <h3>Workspace</h3>
          <button onClick={configure}>
            <Folder />
            {project?.name || "New project"}
          </button>
          {root && (
            <>
              <p>{root}</p>
              <button onClick={() => panel("Commands")}>
                Project commands
              </button>
            </>
          )}
          <h3>Files</h3>
          {!files.length && <p>No attachments yet</p>}
          {files.map((f) => (
            <a
              key={f.id}
              download={f.filename}
              href={"/api/attachments/" + f.id}
            >
              <FileText />
              {f.filename}
            </a>
          ))}
          <h3>Sources</h3>
          {!links.length && <p>Links from this chat will appear here.</p>}
          {links.map((href) => (
            <a key={href} target="_blank" rel="noopener noreferrer" href={href}>
              <ArrowUpRight />
              {href}
            </a>
          ))}
          <button onClick={() => draft("/research ")}>Start research</button>
        </>
      )}
      {coding.includes(tab) && !root && (
        <>
          <p>
            Link a trusted local folder to use coding tools in a project chat.
          </p>
          <button onClick={configure}>Set up project</button>
        </>
      )}
      {root &&
        tab === "Files" &&
        (doc ? (
          <>
            <nav>
              <button
                disabled={loading}
                onClick={() => {
                  preview(false);
                  edit(undefined);
                }}
              >
                <ChevronLeft />
                {dirty ? "Discard edits" : "Files"}
              </button>
              <span>{doc.path}</span>
              <button
                disabled={!dirty || loading}
                onClick={() =>
                  void run(async () => {
                    const result = await work<{ revision: string; diagnostics?: string }>(
                      id,
                      "write",
                      doc,
                    );
                    edit({
                      ...doc,
                      original: doc.text,
                      revision: result.revision,
                      diagnostics: result.diagnostics,
                    });
                  })
                }
              >
                Save
              </button>
            </nav>
            {!dirty && doc.diagnostics && <pre className="ew-file-diagnostics" role="status">{doc.diagnostics}</pre>}
            {webPage(doc.path) && !previewing && (
              <button onClick={() => preview(true)}>Preview</button>
            )}
            {previewing ? (
              <WebPreview
                files={[{ name: doc.path, text: doc.text }]}
                close={() => preview(false)}
              />
            ) : (
              <textarea
                disabled={loading}
                spellCheck={false}
                className="ew-editor"
                aria-label="File editor"
                value={doc.text}
                onChange={(e) => edit({ ...doc, text: e.target.value })}
              />
            )}
          </>
        ) : (
          <>
            <button
              disabled={!path}
              onClick={() => into(path.split("/").slice(0, -1).join("/"))}
            >
              <ChevronLeft />
              {path || root}
            </button>
            {entries.map((f) => (
              <button
                key={f.name}
                disabled={loading}
                onClick={() => {
                  const file = [path, f.name].filter(Boolean).join("/");
                  if (f.dir) into(file);
                  else
                    void run(async () => {
                      const content = await work<Document>(id, "read", {
                        path: file,
                      });
                      edit({ ...content, path: file, original: content.text });
                    });
                }}
              >
                {f.dir ? <Folder /> : <FileText />}
                {f.name}
              </button>
            ))}
          </>
        ))}
      {root && tab === "Changes" && (
        <>
          <p>{root}</p>
          <button
            disabled={busy || loading || !!dirty}
            onClick={() =>
              void run(async () => {
                await work(id, chat?.checkout ? "direct" : "worktree");
                into("");
                edit(undefined);
                await refresh();
              })
            }
          >
            <GitBranch />
            {chat?.checkout
              ? "Return to direct folder"
              : "Create worktree from HEAD"}
          </button>
          <p>
            Returning to the original folder keeps the worktree and branch on
            disk.
          </p>
          <pre>
            {diff.split("\n").map((line, i) => (
              <div key={i} data-diff={line[0]}>
                {line || " "}
              </div>
            ))}
          </pre>
        </>
      )}
      {root && tab === "Terminal" && <ConsoleView id={id} />}
      {root && tab === "Commands" && config && (
        <>
          <h3>OpenCode commands</h3>
          {Object.keys(config.commands).map((name) => (
            <button
              key={name}
              title={config.commands[name]}
              onClick={() => draft("/" + name + " ")}
            >
              /{name}
            </button>
          ))}
          {!Object.keys(config.commands).length && (
            <p>No commands in project or global configuration.</p>
          )}
          {config.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
          <h3>AGENTS.md</h3>
          <pre>{config.instructions || "No project instructions found."}</pre>
        </>
      )}
      {tab === "Resources" && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const fields = Object.fromEntries(new FormData(e.currentTarget));
              void run(async () => {
                const r = await work<{ result: unknown }>(
                  id,
                  "resources",
                  fields,
                );
                show(JSON.stringify(r.result, null, 2));
              });
            }}
          >
            <label>
              MCP server
              <input required name="server" />
            </label>
            <label>
              Resource URI
              <input name="text" placeholder="Leave blank to list resources" />
            </label>
            <button disabled={loading}>Fetch resources</button>
          </form>
          <pre>{resource}</pre>
        </>
      )}
    </aside>
  );
}
