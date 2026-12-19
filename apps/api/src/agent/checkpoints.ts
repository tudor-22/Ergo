import {
  lstat,
  copyFile,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";

type Entry = {
  path: string;
  existed: boolean;
  file?: string;
  expected?: string;
};
async function revision(path: string) {
  try {
    return createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return "absent";
    throw e;
  }
}

/** The files a reply changed, as they were before, so the reply can be undone. */
export type Checkpoint = {
  /** Remember a file's current state before the first change to it. */
  save(absolutePath: string): Promise<void>;
  /** Paths changed so far. */
  paths(): string[];
  record?(path: string): Promise<void>;
};

export function createCheckpoint(directory: string): Checkpoint {
  const entries: Entry[] = [];
  const seen = new Set<string>();
  return {
    async save(absolutePath) {
      if (seen.has(absolutePath)) return;
      seen.add(absolutePath);
      await mkdir(directory, { recursive: true });
      const existed = existsSync(absolutePath);
      const entry: Entry = { path: absolutePath, existed };
      if (existed) {
        entry.file = `f${entries.length}`;
        await copyFile(absolutePath, join(directory, entry.file));
      }
      entries.push(entry);
      await writeFile(join(directory, "index.json"), JSON.stringify(entries), {
        mode: 0o600,
      });
    },
    async record(path) {
      const item = entries.find((e) => e.path === path);
      if (item) {
        item.expected = await revision(path);
        await writeFile(
          join(directory, "index.json"),
          JSON.stringify(entries),
          { mode: 0o600 },
        );
      }
    },
    paths: () => entries.map((entry) => entry.path),
  };
}

/** Puts every file in a checkpoint back, newest change first. Returns the paths restored. */
export async function rollback(
  directory: string,
  within: string,
  reverse?: Checkpoint,
): Promise<string[]> {
  let entries: Entry[];
  try {
    entries = JSON.parse(
      await readFile(join(directory, "index.json"), "utf8"),
    ) as Entry[];
  } catch {
    return [];
  }
  for (const entry of entries) {
    if (entry.expected && entry.expected !== (await revision(entry.path)))
      throw Object.assign(
        new Error("Files changed after the snapshot. Review the current diff."),
        { statusCode: 409 },
      );
  }
  const restored: string[] = [];
  for (const entry of [...entries].reverse()) {
    // Only files inside the workspace are ever touched.
    if (!entry.path.startsWith(within)) continue;
    await reverse?.save(entry.path);
    if (entry.existed && entry.file) {
      await mkdir(dirname(entry.path), { recursive: true });
      await copyFile(join(directory, entry.file), entry.path);
    } else {
      await rm(entry.path, { force: true });
    }
    await reverse?.record?.(entry.path);
    restored.push(entry.path);
  }
  await rm(directory, { recursive: true, force: true });
  return restored;
}

/** Only return web sources captured by this reply's checkpoint. Never accept a client path. */
export async function previewFiles(directory: string, undone: boolean) {
  const dir = undone ? directory + ".redo" : directory;
  const entries = JSON.parse(
    await readFile(join(dir, "index.json"), "utf8"),
  ) as Entry[];
  const files: { name: string; text: string }[] = [];
  let bytesLeft = 4_000_000;
  for (const entry of entries) {
    if (!/\.(?:html?|svg|css|m?js)$/i.test(entry.path) || !entry.expected)
      continue;
    if (undone && (!entry.file || !/^f\d+$/.test(entry.file))) continue;
    const source = undone ? join(dir, entry.file!) : entry.path;
    const info = await lstat(source).catch(() => null);
    if (!info?.isFile() || info.size > Math.min(bytesLeft, 1_000_000)) continue;
    const data = await readFile(source).catch(() => null);
    if (!data || data.length !== info.size || data.includes(0)) continue;
    if (
      !undone &&
      createHash("sha256").update(data).digest("hex") !== entry.expected
    )
      continue;
    bytesLeft -= data.length;
    files.push({ name: basename(entry.path), text: data.toString("utf8") });
  }
  return files;
}
