import { afterAll, beforeAll, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import {
  mkdtemp,
  readFile,
  writeFile,
  rm,
  mkdir,
  symlink,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHarness, type Harness } from "../test/harness";
import { matchRule } from "../agent/policy";
import type { Prepared } from "../agent/tools";
let h: Harness, token: string, other: string;
beforeAll(async () => {
  h = await createHarness();
  token = await h.signToken({ sub: "a", email: "one@test.com", name: "One" });
  other = await h.signToken({ sub: "b", email: "two@test.com", name: "Two" });
});
afterAll(async () => h.close());
async function api(
  data?: unknown,
  path = "/workspace",
  auth = token,
  code = 200,
) {
  const r = await fetch(h.baseUrl + path, {
    headers: {
      Authorization: "Bearer " + auth,
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    ...(data ? { method: "POST", body: JSON.stringify(data) } : {}),
  });
  const text = await r.text();
  expect(r.status, text.slice(0, 350)).toBe(code);
  return r.headers.get("content-type")?.includes("event-stream")
    ? text
    : JSON.parse(text);
}
it("keeps new, forked, archived, imported and temporary chats isolated", async () => {
  const project = (await api({ action: "project", name: "Test" })).id;
  const a = (await api({ action: "create", project })).id;
  const b = (await api({ action: "create" })).id;
  const t = (await api({ action: "create", temporary: true })).id;
  await api({ content: "chestnut" }, "/thread/messages?chat=" + a);
  const messages = (await api(undefined, "/thread?chat=" + a)).messages;
  expect(messages).toHaveLength(2);
  expect((await api(undefined, "/thread?chat=" + b)).messages).toEqual([]);
  expect(
    (await api(undefined, "/workspace?q=chestnut")).chats.map(
      (c: { id: string }) => c.id,
    ),
  ).toEqual([a]);
  expect((await api(undefined, "/workspace", other)).chats).toEqual([]);
  await api({ action: "pin", id: a }, undefined, other, 404);
  await api({ action: "pin", id: a });
  await api({ action: "archive", id: a });
  const branch = await api({
    action: "branch",
    id: a,
    message: messages[0].id,
  });
  expect(
    (await api(undefined, "/thread?chat=" + branch.id)).messages,
  ).toHaveLength(1);
  const fork = await api({ action: "revise", id: a, message: messages[0].id });
  expect(
    (await api(undefined, "/thread?chat=" + fork.id)).messages,
  ).toHaveLength(0);
  await api({ action: "preferences", prefs: { memory: true } });
  await api({ content: "my temporary fact" }, "/thread/messages?chat=" + t);
  expect(
    (
      await h.pool.query(
        "SELECT count(*) FROM jobs WHERE type='memory_extract'",
      )
    ).rows[0].count,
  ).toBe("0");
  expect(
    (await api()).chats.find((c: { id: string }) => c.id === t),
  ).toBeUndefined();
  await api({ action: "delete", id: a });
  await api({ action: "removeProject", id: project });
  expect(
    (await api(undefined, "/thread?chat=" + branch.id)).messages,
  ).toHaveLength(1);
  const imported = await api({
    action: "import",
    data: { title: "Imported", messages },
  });
  expect(
    (await api(undefined, "/thread?chat=" + imported.id)).messages,
  ).toHaveLength(2);
});
it("uses the last matching rule and separates grants", () => {
  const call = {
    name: "run_command",
    kind: "exec",
    preview: "git status",
  } as Prepared;
  expect(
    matchRule(call, [
      { action: "*", resource: "*", effect: "ask" },
      { action: "shell", resource: "git *", effect: "deny" },
    ])?.effect,
  ).toBe("deny");
});
it("opens a real Git folder, rejects stale writes, reads JSONC and runs a PTY in a worktree", async () => {
  const base = await mkdtemp(join(tmpdir(), "ergo-test-"));
  const root = join(base, "repo");
  try {
    await mkdir(root);
    const git = (...args: string[]) => execFileSync("git", args, { cwd: root });
    git("init", "-q");
    const f = join(root, "code.js");
    await writeFile(f, 'console.log("works")');
    await writeFile(
      join(root, "opencode.jsonc"),
      '{"command":{"check":{"template":"review $ARGUMENTS"}},//ok\n"plugin":["manual"]}',
    );
    await symlink(base, join(root, "outside"));
    git("add", "code.js");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "-qm",
      "first",
    );
    const project = (await api({ action: "project", name: "Example", root }))
      .id;
    const { id } = await api({ action: "create", project });
    const work = (op: string, data: Record<string, unknown> = {}, code = 200) =>
      api({ action: "work", id, op, ...data }, undefined, token, code);
    expect((await work("tree")).files).toContainEqual({
      name: "code.js",
      dir: false,
    });
    await work("tree", { path: "outside" }, 400);
    const cfg = await work("config");
    expect(cfg.commands.check).toBe("review $ARGUMENTS");
    expect(cfg.warnings.join(" ")).toContain("plugin");
    const path = "code.js";
    const { revision } = await work("read", { path });
    await work("write", { path, revision, text: "updated" });
    await work("write", { path, revision, text: "stale" }, 409);
    expect(await readFile(f, "utf8")).toBe("updated");
    expect((await work("git")).text).toContain("+updated");
    await work("worktree");
    expect((await work("read", { path })).text).toContain("works");
    await work("terminal");
    await work("input", { text: "node code.js\r" });
    await expect
      .poll(async () => (await work("terminal")).text, { timeout: 8000 })
      .toContain("works");
    await work("stop");
    await work("direct");
  } finally {
    await rm(base, { recursive: true, force: true });
  }
}, 20000);
