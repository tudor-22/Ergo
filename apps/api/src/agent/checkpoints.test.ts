import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { createCheckpoint, rollback, previewFiles } from "./checkpoints";

it("only previews recorded web files at the saved revision, including after undo", async () => {
  const root = await mkdtemp(join(tmpdir(), "ergo-preview-"));
  try {
    const dir = join(root, "snapshot"),
      page = join(root, "test.html"),
      other = join(root, "notes.txt");
    const checkpoint = createCheckpoint(dir);
    await writeFile(page, "original");
    for (const path of [page, other]) {
      await checkpoint.save(path);
      await writeFile(path, "updated");
      await checkpoint.record?.(path);
    }
    const view = [{ name: "test.html", text: "updated" }];
    expect(await previewFiles(dir, false)).toEqual(view);
    await writeFile(page, "newer");
    expect(await previewFiles(dir, false)).toEqual([]);
    await writeFile(page, "updated");
    await rollback(dir, root, createCheckpoint(dir + ".redo"));
    expect(await previewFiles(dir, true)).toEqual(view);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
