import { previewAction } from "./preview";
import { previewFiles } from "../agent/checkpoints";
import { unlink } from "node:fs/promises";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { withUser, type DbClient } from "../db/pool";
import type { ServerDeps } from "../deps";
import { getOrCreateThread } from "../services/thread";
import { checkStartFolder } from "../agent/settings";
import { codingTools, projectConfig } from "./workbench";
import { UUID_PATTERN } from "./uuid";

export function problem(message: string, statusCode = 400): never {
  throw Object.assign(new Error(message), { statusCode });
}
export function chatId(request: FastifyRequest) {
  const id = (request.query as { chat?: string }).chat;
  if (id !== undefined && (typeof id !== "string" || !UUID_PATTERN.test(id)))
    problem("Invalid conversation");
  return id;
}
const rule = z.object({
  action: z.string().min(1).max(100),
  resource: z.string().min(1).max(500),
  effect: z.enum(["ask", "allow", "deny"]),
});
const preferences = z
  .object({
    onboarding: z.enum(["model", "access", "chat", "projects", "browser", "tasks", "start", "done"]),
    memory: z.boolean(),
    showThinking: z.boolean(),
    instructions: z.string().max(8000),
    rules: z.array(rule).max(200),
    voice: z.string().max(200),
    notify: z.boolean(),
    sound: z.boolean(),
    interactiveUi: z.boolean(),
    zoom: z.number().min(80).max(140),
    accent: z.string().regex(/^#[0-9a-f]{6}$/i),
    reducedMotion: z.boolean(),
    language: z.string().max(40),
    contrast: z.boolean(),
    imageEndpoint: z.string().max(500),
  })
  .partial();

export async function workspaceContext(
  client: DbClient,
  user: string,
  id: string,
) {
  const {
    rows: [row],
  } = await client.query(
    `SELECT coalesce(c.checkout,p.root,'') AS root, p.instructions,
    c.temporary, u.preferences FROM conversations c JOIN users u ON c.user_id=u.id
    LEFT JOIN projects p ON p.id=c.project_id WHERE c.id=$1 AND c.user_id=$2`,
    [id, user],
  );
  if (!row) problem("Chat unavailable", 404);
  const prefs = preferences.parse(row.preferences);
  const root: string = row.root;
  const config = root ? await projectConfig(root) : null;
  return {
    root,
    memory: !!prefs.memory && !row.temporary,
    rules: prefs.rules ?? [],
    commands: config?.commands ?? {},
    instructions: [prefs.instructions, row.instructions, config?.instructions]
      .filter(Boolean)
      .join("\n\n"),
  };
}

export async function deleteChat(
  deps: ServerDeps,
  user: string,
  id?: string,
  remove = false,
) {
  const mirrors = await withUser(deps.pool, user, async (client) => {
    const chat = await getOrCreateThread(client, user, id);
    const args = [chat.id, user];
    const files = await client.query(
      "DELETE FROM attachments WHERE conversation_id=$1 AND user_id=$2 RETURNING storage_path",
      args,
    );
    if (remove)
      await client.query(
        "DELETE FROM conversations WHERE id=$1 AND user_id=$2",
        args,
      );
    else {
      await client.query(
        "DELETE FROM messages WHERE conversation_id=$1 AND user_id=$2",
        args,
      );
      await client.query(
        "DELETE FROM day_summaries WHERE conversation_id=$1 AND user_id=$2",
        args,
      );
      await client.query(
        "UPDATE conversations SET metadata='{}',updated_at=now() WHERE id=$1 AND user_id=$2",
        args,
      );
    }
    return files.rows;
  });
  await Promise.all(
    mirrors.map((f) => unlink(f.storage_path).catch(() => undefined)),
  );
}
const transfer = z.object({
  title: z.string().max(300),
  messages: z
    .array(
      z.object({
        role: z.enum(["assistant", "user"]),
        content: z.string().max(500000),
      }),
    )
    .max(10000),
});
const input = z.object({
  action: z.string(),
  id: z.uuid().optional(),
  project: z.uuid().nullable().optional(),
  name: z.string().trim().min(1).max(200).optional(),
  instructions: z.string().max(8000).default(""),
  root: z.string().trim().default(""),
  prefs: preferences.optional(),
  data: transfer.optional(),
  message: z.uuid().optional(),
  temporary: z.boolean().optional(),
});
export function workspaceRoutes(app: FastifyInstance, deps: ServerDeps) {
  app.get("/workspace", async (request) => {
    const user = request.authUser!.id;
    const expired = await withUser(deps.pool, user, (c) =>
      c.query(
        "SELECT id FROM conversations WHERE user_id=$1 AND temporary AND updated_at<now()-interval '24 hours'",
        [user],
      ),
    );
    for (const row of expired.rows) {
      await deleteChat(deps, user, row.id, true);
      close(user, row.id);
    }
    const search = String((request.query as { q?: string }).q ?? "").slice(
      0,
      160,
    );
    return withUser(deps.pool, user, async (client) => {
      const projects = await client.query(
        "SELECT id,name,root,instructions FROM projects WHERE user_id=$1 ORDER BY created_at DESC",
        [user],
      );
      const chats = await client.query(
        `SELECT id,title,pinned,archived_at AS archived,project_id AS project, checkout, updated_at AS updated
        FROM conversations c WHERE user_id=$1 AND NOT temporary AND
        ($2='' OR title ILIKE '%'||$2||'%' OR EXISTS(SELECT 1 FROM messages m WHERE m.conversation_id=c.id AND m.content ILIKE '%'||$2||'%'))
        ORDER BY pinned DESC,updated_at DESC`,
        [user, search],
      );
      const files = await client.query(
        `SELECT a.id,a.filename,a.kind,a.mime,a.conversation_id AS chat,a.size_bytes AS size FROM attachments a
        JOIN conversations c ON c.id=a.conversation_id WHERE a.user_id=$1 AND NOT c.temporary ORDER BY a.created_at DESC`,
        [user],
      );
      const prefs = (
        await client.query("SELECT preferences FROM users WHERE id=$1", [user])
      ).rows[0].preferences;
      return {
        projects: projects.rows,
        chats: chats.rows,
        files: files.rows,
        prefs,
      };
    });
  });
  const { work, close } = codingTools(app, deps);
  app.post("/workspace", { bodyLimit: 16000000 }, async (request) => {
    const user = request.authUser!.id;
    const parsed = input.safeParse(request.body);
    if (!parsed.success) problem(parsed.error.issues[0].message);
    const {
      action,
      id,
      project,
      name,
      root,
      instructions,
      prefs,
      data,
      message,
      temporary,
    } = parsed.data;
    if (action === "browser") return previewAction(deps, request.body);
    if (action === "preview" && message) {
      const {
        rows: [row],
      } = await withUser(deps.pool, user, (client) =>
        client.query(
          "SELECT metadata FROM messages WHERE user_id=$1 AND id=$2 AND role='assistant'",
          [user, message],
        ),
      );
      if (
        !row ||
        !row.metadata?.tools?.some(
          (tool: { name: string; status: string }) =>
            ["edit_file", "write_file"].includes(tool.name) &&
            tool.status === "done",
        )
      )
        problem("Preview unavailable", 404);
      const files = await previewFiles(
        deps.agent.checkpointDir(message),
        row.metadata.undone === true,
      ).catch(() => []);
      if (!files.some((f) => /\.(html?|svg)$/i.test(f.name)))
        problem(
          "This version is unavailable. Open the current file in Files.",
          409,
        );
      return { files };
    }
    if (action === "work") return work(user, request.body);
    if (action === "delete" && id) {
      await deleteChat(deps, user, id, true);
      close(user, id);
      for (const task of await deps.agent.schedules.list(user))
        if (task.conversationId === id)
          await deps.agent.schedules.remove(task.id);
      return { ok: true };
    }
    return withUser(deps.pool, user, async (client) => {
      const query = async (sql: string, args: unknown[]) => {
        const r = await client.query(sql, args);
        return r.rows[0] ?? problem("Item unavailable", 404);
      };
      if (action === "preferences" && prefs)
        return query(
          "UPDATE users SET preferences=preferences || $2::jsonb WHERE id=$1 RETURNING preferences",
          [user, prefs],
        );
      if (action === "project" && name) {
        if (root && checkStartFolder(root))
          problem("Choose an existing absolute folder");
        if (id) {
          const affected = await client.query(
            "UPDATE conversations SET checkout=NULL WHERE project_id=$1 AND user_id=$2 AND EXISTS(SELECT 1 FROM projects WHERE id=$1 AND root<>$3) RETURNING id",
            [id, user, root],
          );
          for (const c of affected.rows) close(user, c.id);
        }
        if (id)
          return query(
            "UPDATE projects SET name=$3,root=$4,instructions=$5 WHERE id=$1 AND user_id=$2 RETURNING id",
            [id, user, name, root, instructions],
          );
        return query(
          "INSERT INTO projects(user_id,name,root,instructions) VALUES($1,$2,$3,$4) RETURNING id",
          [user, name, root, instructions],
        );
      }
      if (action === "removeProject" && id) {
        const affected = await client.query(
          "UPDATE conversations SET checkout=NULL WHERE project_id=$1 AND user_id=$2 RETURNING id",
          [id, user],
        );
        for (const c of affected.rows) close(user, c.id);
      }
      if (action === "removeProject" && id)
        return query(
          "DELETE FROM projects WHERE user_id=$1 AND id=$2 RETURNING id",
          [user, id],
        );
      if (project)
        await query("SELECT id FROM projects WHERE id=$1 AND user_id=$2", [
          project,
          user,
        ]);
      if (action === "create" || (action === "import" && data)) {
        const chat = await query(
          "INSERT INTO conversations(user_id,project_id,title,temporary) VALUES($1,$2,$3,$4) RETURNING id",
          [
            user,
            project ?? null,
            data?.title ?? "New conversation",
            !!temporary,
          ],
        );
        if (data)
          for (const m of data.messages)
            await client.query(
              "INSERT INTO messages(user_id,conversation_id,role,content) VALUES($1,$2,$3,$4)",
              [user, chat.id, m.role, m.content],
            );
        return chat;
      }
      if (!id) problem("Select a chat");
      const chat = await query(
        "SELECT * FROM conversations WHERE id=$1 AND user_id=$2 FOR UPDATE",
        [id, user],
      );
      if ((action === "branch" || action === "revise") && message) {
        const source = await query(
          "SELECT seq FROM messages WHERE id=$1 AND conversation_id=$2",
          [message, id],
        );
        const fork = await query(
          "INSERT INTO conversations(user_id,project_id,title,checkout) VALUES($1,$2,$3,$4) RETURNING id",
          [user, chat.project_id, "Branch · " + chat.title, chat.checkout],
        );
        await client.query(
          `INSERT INTO messages(user_id,conversation_id,role,content,created_at,metadata)
          SELECT user_id,$1,role,content,created_at,metadata-'tools' FROM messages WHERE conversation_id=$2 AND seq<$3::bigint+($4::integer) ORDER BY seq`,
          [fork.id, id, source.seq, action === "branch" ? 1 : 0],
        );
        return fork;
      }
      if (action === "rename" && name)
        return query(
          "UPDATE conversations SET title=$2 WHERE id=$1 RETURNING id",
          [id, name],
        );
      if (action === "move") close(user, id);
      if (action === "move")
        return query(
          "UPDATE conversations SET project_id=$2,checkout=NULL WHERE id=$1 RETURNING id",
          [id, project ?? null],
        );
      if (action === "pin")
        return query(
          "UPDATE conversations SET pinned=NOT pinned WHERE id=$1 RETURNING id",
          [id],
        );
      if (action === "save")
        return query(
          "UPDATE conversations SET temporary=false WHERE id=$1 RETURNING id",
          [id],
        );
      if (action === "archive")
        return query(
          "UPDATE conversations SET archived_at=CASE WHEN archived_at IS NULL THEN now() END WHERE id=$1 RETURNING id",
          [id],
        );
      problem("Unknown action");
    });
  });
}
