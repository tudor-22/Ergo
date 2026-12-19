import { fileDiagnostics } from "../agent/diagnostics";
import { saveAttachment } from "../services/attachments";
import { MAX_ATTACHMENT_BYTES } from "@ergo/shared";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  chmod,
  readFile,
  readdir,
  realpath,
  rename,
  stat,
  writeFile,
  unlink,
} from "node:fs/promises";
import { dirname, join, relative, sep, isAbsolute } from "node:path";
import { homedir } from "node:os";
import { createRequire } from "node:module";
import { promisify } from "node:util";
import { parse, type ParseError } from "jsonc-parser";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withUser } from "../db/pool";
import { createPaths } from "../agent/workspace";
import type { ServerDeps } from "../deps";
import { problem } from "./workspace";

const run = promisify(execFile);
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !/^ERGO_|DATABASE|ELECTRON_RUN_AS_NODE/.test(key),
  ),
) as Record<string, string>;
async function optional(path: string) {
  try {
    if ((await stat(path)).size < 200000) return await readFile(path, "utf8");
  } catch {}
  return "";
}
export async function projectConfig(root: string) {
  const commands: Record<string, string> = Object.create(null);
  const warnings: string[] = [];
  for (const dir of [join(homedir(), ".config/opencode"), root]) {
    for (const file of ["opencode.json", "opencode.jsonc"]) {
      const text = await optional(join(dir, file));
      if (!text) continue;
      const errors: ParseError[] = [];
      const config = parse(text, errors, { allowTrailingComma: true });
      if (errors.length || !config || typeof config !== "object") {
        warnings.push(file + ": invalid JSON");
        continue;
      }
      for (const field of Object.keys(config))
        if (!["$schema", "command", "commands", "permissions"].includes(field))
          warnings.push(file + " · " + field + " requires manual setup");
      for (const [name, item] of Object.entries(
        config.commands ?? config.command ?? {},
      )) {
        const template =
          typeof item === "string"
            ? item
            : (item as { template?: string })?.template;
        if (typeof template === "string") commands[name] = template;
      }
      if (config.permissions)
        warnings.push("Review permissions in Settings before applying them.");
    }
    for (const sub of ["commands", "command"]) {
      const path = join(dir === root ? join(dir, ".opencode") : dir, sub);
      for (const file of await readdir(path).catch(() => [])) {
        if (file.endsWith(".md"))
          commands[file.slice(0, -3)] = (
            await optional(join(path, file))
          ).replace(/^---[\s\S]*?\n---\s*/, "");
      }
    }
  }
  return {
    commands,
    warnings,
    instructions: (await optional(join(root, "AGENTS.md"))).slice(0, 20000),
  };
}
const schema = z.object({
  id: z.uuid(),
  op: z.enum([
    "tree",
    "read",
    "write",
    "git",
    "worktree",
    "direct",
    "terminal",
    "input",
    "stop",
    "config",
    "resources",
    "image",
  ]),
  path: z.string().max(4096).default("."),
  text: z.string().max(1000000).default(""),
  revision: z.string().optional(),
  offset: z.number().int().nonnegative().default(0),
  cols: z.number().int().min(10).max(500).default(90),
  rows: z.number().int().min(2).max(300).default(24),
  server: z.string().optional(),
});
type Terminal = {
  root: string;
  pty: import("node-pty").IPty;
  log: string;
  offset: number;
  closed: boolean;
};
export function codingTools(app: FastifyInstance, deps: ServerDeps) {
  const sessions = new Map<string, Terminal>();
  const writers = new Set<string>();
  app.addHook("onClose", async () => {
    for (const s of sessions.values()) if (!s.closed) s.pty.kill();
  });
  const close = (user: string, id: string) => {
    const key = user + ":" + id;
    const term = sessions.get(key);
    if (term && !term.closed) term.pty.kill();
    sessions.delete(key);
    deps.agent.release(id);
  };
  const work = async (user: string, body: unknown) => {
    const parsed = schema.safeParse(body);
    if (!parsed.success) problem("Invalid workspace operation");
    const { id, op, path, text, revision, offset, cols, rows, server } =
      parsed.data;
    const chat = await withUser(
      deps.pool,
      user,
      async (client) =>
        (
          await client.query(
            `SELECT c.checkout,p.root,u.preferences FROM conversations c LEFT JOIN projects p ON p.id=c.project_id
       JOIN users u ON u.id=c.user_id WHERE c.user_id=$1 AND c.id=$2`,
            [user, id],
          )
        ).rows[0],
    );
    if (!chat) problem("Chat unavailable", 404);
    if (op === "resources" && server) {
      await deps.agent.mcp.tools(await deps.agent.mcpServers());
      return { result: await deps.agent.mcp.resources(server, text) };
    }
    if (op === "image") {
      const endpoint = new URL(
        chat.preferences.imageEndpoint ||
          "http://127.0.0.1:7860/sdapi/v1/txt2img",
      );
      if (
        endpoint.protocol !== "https:" &&
        !["localhost", "127.0.0.1"].includes(endpoint.hostname)
      )
        problem("Use HTTPS or a local server");
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt: text,
          steps: 20,
          response_format: "b64_json",
        }),
        signal: AbortSignal.timeout(180000),
      });
      if (!res.ok) problem("Image provider returned " + res.status);
      const result = (await res.json()) as {
        images?: string[];
        data?: { b64_json: string }[];
      };
      const png = result.images?.[0] ?? result.data?.[0]?.b64_json;
      if (!png) problem("Expected a base64 image");
      const buffer = Buffer.from(png, "base64");
      if (
        buffer.length > MAX_ATTACHMENT_BYTES ||
        buffer.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
      )
        problem("Expected a PNG within the attachment limit");
      const attachment = await saveAttachment(deps.pool, user, {
        filename: "Ergo-" + Date.now() + ".png",
        mime: "image/png",
        buffer,
      });
      await withUser(deps.pool, user, (c) =>
        c.query(
          "UPDATE attachments SET conversation_id=$1 WHERE id=$2 AND user_id=$3",
          [id, attachment.id, user],
        ),
      );
      return { image: "/api/attachments/" + attachment.id };
    }
    if (!chat.root) problem("Link a local folder in project settings first.");
    const root = await realpath(chat.checkout || chat.root);
    const file = createPaths(root).resolve(path, { write: op === "write" });
    const rel = relative(root, file);
    if (
      rel === ".." ||
      rel.startsWith(".." + sep) ||
      isAbsolute(rel) ||
      rel.split(sep).includes(".git")
    )
      problem("Choose a file inside this workspace");
    const git = async (...args: string[]) =>
      (
        await run("git", ["-C", root, ...args], {
          env,
          timeout: 30000,
          maxBuffer: 4000000,
        })
      ).stdout;
    if (op === "config") return projectConfig(root);
    if (op === "tree") {
      const files = (await readdir(file, { withFileTypes: true }))
        .filter(
          (f) =>
            ![
              ".git",
              "node_modules",
              ".data",
              ".next",
              ".next-desktop",
            ].includes(f.name) && !f.isSymbolicLink(),
        )
        .map((f) => ({ name: f.name, dir: f.isDirectory() }))
        .sort(
          (a, b) =>
            Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name),
        );
      return { files };
    }
    if (op === "read" || op === "write") {
      if (writers.has(file)) problem("A save is already in progress", 409);
      writers.add(file);
      try {
        const info = await stat(file);
        if (!info.isFile() || info.size > 1000000)
          problem("Open a text file up to 1 MB");
        const bytes = await readFile(file);
        const content = bytes.toString("utf8");
        if (content.includes("\0") || !Buffer.from(content).equals(bytes))
          problem("Binary file");
        if (op === "read") return { text: content, revision: digest(content) };
        if (digest(content) !== revision)
          problem("File changed. Reopen it before saving.", 409);
        const temp = file + "." + randomUUID();
        try {
          await writeFile(temp, text, { flag: "wx", mode: info.mode });
          await rename(temp, file);
        } finally {
          await unlink(temp).catch(() => undefined);
        }
        return { revision: digest(text), diagnostics: await fileDiagnostics(file, root) };
      } finally {
        writers.delete(file);
      }
    }
    if (op === "git")
      return {
        text: [
          await git("status", "--short", "--branch"),
          await git("diff", "--no-ext-diff"),
          await git("diff", "--cached", "--no-ext-diff"),
          await git("worktree", "list"),
        ].join("\n"),
      };
    const key = user + ":" + id;
    if (sessions.get(key)?.pty && sessions.get(key)?.root !== root)
      close(user, id);
    if (op === "worktree" || op === "direct") {
      if (sessions.get(key)?.closed === false)
        problem("Stop the terminal before switching folders.");
      let checkout = null;
      if (op === "worktree") {
        if (chat.checkout) problem("Already using a worktree");
        checkout = join(dirname(root), "ergo-" + id.slice(0, 8));
        await git(
          "worktree",
          "add",
          "-b",
          "ergo/" + id.slice(0, 8),
          checkout,
          "HEAD",
        );
      }
      await withUser(deps.pool, user, (c) =>
        c.query(
          "UPDATE conversations SET checkout=$1 WHERE id=$2 AND user_id=$3",
          [checkout, id, user],
        ),
      );
      deps.agent.release(id);
      return { checkout };
    }
    let term = sessions.get(key);
    if (op === "stop") {
      if (term && !term.closed) term.pty.kill();
      sessions.delete(key);
      return { ok: true };
    }
    if (!term && op === "terminal") {
      const pty = await import("node-pty");
      if (process.platform !== "win32") {
        const require = createRequire(import.meta.url);
        const helper = join(
          dirname(require.resolve("node-pty/package.json")),
          "prebuilds",
          process.platform + "-" + process.arch,
          "spawn-helper",
        );
        await chmod(helper, 0o755).catch(() => undefined);
      }
      const session: Terminal = {
        root,
        pty: pty.spawn(
          process.platform === "win32"
            ? "powershell.exe"
            : process.env.SHELL || "/bin/sh",
          [],
          { cwd: root, env, cols, rows, name: "xterm-256color" },
        ),
        log: "",
        offset: 0,
        closed: false,
      };
      session.pty.onData((chunk) => {
        session.log += chunk;
        session.offset += chunk.length;
        if (session.log.length > 500000)
          session.log = session.log.slice(-250000);
      });
      session.pty.onExit(() => {
        session.closed = true;
      });
      sessions.set(key, session);
      term = session;
    }
    if (!term) problem("Terminal closed");
    if (!term.closed) {
      if (term.pty.cols !== cols || term.pty.rows !== rows)
        term.pty.resize(cols, rows);
      if (op === "input") term.pty.write(text);
    }
    return {
      text: term.log.slice(Math.max(0, term.log.length - term.offset + offset)),
      offset: term.offset,
      closed: term.closed,
    };
  };
  return { close, work };
}
