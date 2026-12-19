"use client";
import * as Symbols from "./menu-symbols";

import type { ToolDecision, ToolRecord } from "@ergo/shared";
import { useEffect, useRef, useState } from "react";

import {
  FileDiff,
  Undo2,
  Redo2,
} from "lucide-react";
import { WebPreview, webPage, type WebFile } from "./web-preview";
import { request } from "./workspace-client";
import { decideTool, undoMessage } from "./agent-client";
import styles from "./tool-cards.module.css";

const PAST: Record<string, string> = {
  Read: "Read",
  List: "Listed",
  Find: "Searched for",
  Search: "Searched for",
  Edit: "Edited",
  Create: "Created",
  Replace: "Replaced",
  Run: "Ran",
};

/** "Edited README.md" once done, "Edit README.md" while it is still to happen. */
function rowLabel(tool: ToolRecord): { verb: string; target: string } {
  const [first, ...rest] = tool.summary.split(" ");
  const done = tool.status === "done";
  return {
    verb: done ? (PAST[first] ?? first) : first,
    target: rest.join(" "),
  };
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** One line for the whole trail, such as "Edited 2 files, ran a command". */
export function trailSummary(tools: ToolRecord[]): string {
  tools = tools.filter((tool) => tool.name !== "plan_update");
  const count = (names: string[]) =>
    tools.filter((t) => names.includes(t.name) && t.status !== "rejected")
      .length;
  const edits = count(["write_file", "edit_file"]);
  const runs = count(["run_command"]);
  const reads = count(["read_file"]);
  const looks = count(["list_dir", "find_files", "grep"]);
  const parts: string[] = [];
  if (edits) parts.push(`edited ${edits} ${plural(edits, "file", "files")}`);
  if (runs) parts.push(runs === 1 ? "ran a command" : `ran ${runs} commands`);
  if (reads) parts.push(`read ${reads} ${plural(reads, "file", "files")}`);
  if (looks)
    parts.push(looks === 1 ? "looked around" : `looked around ${looks} times`);
  if (parts.length === 0) return "Worked";
  const text = parts.join(", ");
  return text[0].toUpperCase() + text.slice(1);
}

function Diff({ text }: { text: string }) {
  return (
    <pre className={styles.diff} tabIndex={0}>
      {text.split("\n").map((line, index) => (
        <span
          key={index}
          data-kind={
            line.startsWith("+")
              ? "add"
              : line.startsWith("-")
                ? "del"
                : line.startsWith("@@")
                  ? "hunk"
                  : "ctx"
          }
        >
          {line}
          {"\n"}
        </span>
      ))}
    </pre>
  );
}

function Details({ tool }: { tool: ToolRecord }) {
  return (
    <div className={styles.body}>
      {tool.preview ? (
        tool.name.startsWith("browser_") ? (
          <div className={styles.browserDetails}>{tool.preview}</div>
        ) : tool.kind === "exec" ? (
          <pre className={styles.command}>$ {tool.preview}</pre>
        ) : (
          <Diff text={tool.preview} />
        )
      ) : null}
      {tool.output && tool.kind !== "write" ? (
        <pre className={styles.output}>{tool.output}</pre>
      ) : null}
      {tool.output && tool.kind === "write" && tool.status !== "done" ? (
        <p className={styles.note}>{tool.output}</p>
      ) : null}
    </div>
  );
}

function Row({ tool }: { tool: ToolRecord }) {
  const [open, setOpen] = useState(false);
  const { verb, target } = rowLabel(tool);
  const hasDetails = Boolean(tool.preview || tool.output);
  return (
    <li className={styles.row} data-status={tool.status}>
      <button
        type="button"
        className={styles.rowHead}
        aria-expanded={hasDetails ? open : undefined}
        disabled={!hasDetails}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={styles.verb}>{verb}</span>
        <span className={styles.target}>{target}</span>
        {tool.status === "error" ||
        tool.status === "denied" ||
        tool.status === "rejected" ? (
          <span className={styles.flag}>
            {tool.status === "rejected" ? "declined" : "failed"}
          </span>
        ) : null}
        {hasDetails ? (
          <svg
            className={styles.chev}
            viewBox="0 0 16 16"
            width="14"
            height="14"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="m6 3.5 4.5 4.5L6 12.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
      </button>
      {open ? <Details tool={tool} /> : null}
    </li>
  );
}

/** The steps taken, one quiet row each, shown inside the thinking toggle. */
export function ToolTrail({ tools }: { tools: ToolRecord[] }) {
  const shown = tools.filter(
    (tool) =>
      tool.status !== "awaiting-approval" && tool.name !== "plan_update",
  );
  if (shown.length === 0) return null;
  return (
    <ul className={styles.trail} aria-label="Steps taken">
      {shown.map((tool) => (
        <Row key={tool.id} tool={tool} />
      ))}
    </ul>
  );
}

export function WorkEvent({ tool }: { tool: ToolRecord }) {
  const { verb, target } = rowLabel(tool);
  const Icon =
    tool.name.startsWith("browser_") ? Symbols.Globe : tool.kind === "exec"
      ? Symbols.Terminal
      : tool.kind === "write"
        ? Symbols.Pencil
        : tool.name === "read_file"
          ? Symbols.FileText
          : Symbols.Search;
  const failed = ["denied", "error", "rejected"].includes(tool.status);
  return (
    <details className={styles.event}>
      <summary>
        <Icon size={15} />
        <span>
          {verb} {target}
          {failed ? " · " + tool.status : ""}
        </span>
      </summary>
      <Details tool={tool} />
    </details>
  );
}

function Approval({ tool }: { tool: ToolRecord }) {
  const [answered, setAnswered] = useState(false);
  const order = tool.name === "browser_place_order";
  const handoff = tool.name === "browser_handoff";
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, []);
  async function answer(decision: ToolDecision) {
    setAnswered(true);
    if (!(await decideTool(tool.id, decision))) setAnswered(false);
  }
  return (
    <div
      ref={ref}
      className={styles.approval}
      role="group"
      aria-label={`Approve: ${tool.summary}`}
    >
      <p className={styles.approvalTitle}>{tool.summary}</p>
      <Details tool={tool} />
      {order && <p className={styles.note}>Check the store, items, delivery and total in Browser. Approval submits this order once and may charge your payment method.</p>}
      {handoff && <p className={styles.note}>Open Browser and finish this step on the store page. Keep passwords and payment details out of chat. Return here when ready.</p>}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.allow}
          disabled={answered}
          onClick={() => void answer("once")}
        >
          {order ? "Approve and place order" : handoff ? "Continue" : "Allow once"}
        </button>
        {!order && !handoff && <button
          type="button"
          className={styles.ghost}
          disabled={answered}
          onClick={() => void answer("always")}
        >
          Always allow this
        </button>}
        <button
          type="button"
          className={styles.ghost}
          disabled={answered}
          onClick={() => void answer("reject")}
        >
          Decline
        </button>
      </div>
    </div>
  );
}

/** What always stays in view: calls waiting for an answer, and the undo for a finished reply. */
export function ToolActions({
  messageId,
  tools,
  undone,
  streaming,
  onUndone,
}: {
  messageId: string;
  tools: ToolRecord[];
  undone: boolean;
  streaming: boolean;
  onUndone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const waiting = tools.filter((tool) => tool.status === "awaiting-approval");
  const [changes, showChanges] = useState(false);
  const [files, showFiles] = useState<WebFile[]>([]);
  const edits = tools.filter(
    (tool) =>
      tool.status === "done" && ["write_file", "edit_file"].includes(tool.name),
  );
  const targets = Array.from(new Set(edits.map((t) => rowLabel(t).target)));
  const changed = targets.length > 0;
  const title =
    targets.length === 1
      ? rowLabel(edits[0]).verb + " " + targets[0].split(/[\\/]/).pop()
      : "Edited " + targets.length + " files";
  const diff = edits.flatMap((t) => t.preview?.split("\n") ?? []);
  const added = diff.filter((l) => l.startsWith("+")).length;
  const removed = diff.filter((l) => l.startsWith("-")).length;
  const truncated = edits.some(
    (t) =>
      (t.preview?.length ?? 0) >= 8000 ||
      /… \d+ more lines/.test(t.preview ?? "") ||
      t.preview?.split("\n").length === 200,
  );
  async function preview() {
    if (files.length) {
      showFiles([]);
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const response = await request<{ files: WebFile[] }>({
        action: "preview",
        message: messageId,
      });
      showFiles(response.files);
      showChanges(false);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Preview unavailable");
    } finally {
      setBusy(false);
    }
  }

  async function undo() {
    setBusy(true);
    const restored = await undoMessage(messageId);
    setBusy(false);
    if (restored === null)
      setNote(
        "Could not restore this version. Check for newer changes to the files.",
      );
    else {
      setNote(null);
      onUndone();
    }
  }

  if (waiting.length === 0 && !(changed && !streaming)) return null;
  return (
    <div className={styles.stack}>
      {waiting.map((tool) => (
        <Approval key={tool.id} tool={tool} />
      ))}
      {changed && !streaming ? (
        <section className={styles.result} aria-label="File changes">
          <div className={styles.resultRow}>
            <span className={styles.tile}>
              <FileDiff aria-hidden="true" />
            </span>
            <div className={styles.details}>
              <strong title={targets.join("\n")}>{title}</strong>
              {undone ? (
                <span>Undone</span>
              ) : diff.length > 0 ? (
                <span className={styles.stats}>
                  <span>+{added}</span> <span>−{removed}</span>
                  {truncated ? " shown" : ""}
                </span>
              ) : null}
            </div>
            <div className={styles.buttons}>
              <button
                type="button"
                className={styles.undo}
                title={
                  undone
                    ? "Redo all changes in this reply"
                    : "Undo all changes in this reply"
                }
                disabled={busy}
                onClick={() => void undo()}
              >
                {undone ? (
                  <>
                    Redo <Redo2 />
                  </>
                ) : (
                  <>
                    Undo <Undo2 />
                  </>
                )}
              </button>
              {targets.some(webPage) && (
                <button
                  type="button"
                  aria-expanded={files.length > 0}
                  className={styles.action}
                  disabled={busy}
                  onClick={() => void preview()}
                >
                  {files.length ? "Hide preview" : "Preview"}
                </button>
              )}
              <button
                type="button"
                className={styles.action}
                aria-expanded={changes}
                onClick={() => {
                  showFiles([]);
                  showChanges(!changes);
                }}
              >
                {changes ? "Hide changes" : "View changes"}
              </button>
            </div>
          </div>
          {changes &&
            edits.map((tool) => (
              <div className={styles.patch} key={tool.id}>
                <p>{rowLabel(tool).target}</p>
                {tool.preview ? (
                  <Diff text={tool.preview} />
                ) : (
                  <p>Diff unavailable</p>
                )}
              </div>
            ))}
          {files.length > 0 && (
            <WebPreview files={files} close={() => showFiles([])} />
          )}
          {note ? (
            <p role="alert" className={styles.error}>
              {note}
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/** Keep the individual tool outputs accessible behind a compact activity line. */
export function WorkGroup({
  expanded = false,
  tools,
  onOpenImage,
}: {
  expanded?: boolean;
  tools: ToolRecord[];
  onOpenImage: (
    items: import("./image-viewer").ViewerItem[],
    index: number,
  ) => void;
}) {
  const shots = tools.flatMap((tool) =>
    tool.screenshotId
      ? [
          {
            src: "/api/attachments/" + tool.screenshotId,
            caption: tool.summary,
            filename: "Preview-" + tool.screenshotId.slice(0, 8) + ".jpg",
          },
        ]
      : [],
  );
  const kinds = [
    ...new Set(
      tools.map((t) =>
        t.kind === "write" ? "Edit" : t.kind === "exec" ? "Execute" : "Read",
      ),
    ),
  ];
  return (
    <>
      {expanded || tools.length === 1 ? (
        tools.map(tool => <WorkEvent key={tool.id} tool={tool} />)
      ) : (
        <details className={styles.workGroup}>
          <summary>
            Used {tools.length} <span>{kinds.join(", ")}</span>
          </summary>
          {tools.map((tool) => (
            <WorkEvent key={tool.id} tool={tool} />
          ))}
        </details>
      )}
      {shots.length > 0 && (
        <div className={styles.captures}>
          {shots.map((shot, i) => (
            <button
              key={shot.src}
              type="button"
              title={shot.caption}
              onClick={() => onOpenImage(shots, i)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={shot.src}
                alt={"Browser screenshot " + (i + 1)}
                width={132}
                height={88}
              />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
