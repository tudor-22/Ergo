import { it, expect } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileDiagnostics } from "./diagnostics";

it.each([
  ["ts", 'const price: number = "high";', "const price: number = 4;"],
  ["py", 'price: int = "high"', "price: int = 4"],
])(
  "reports and clears %s type errors",
  async (ext, bad, good) => {
    const dir = await mkdtemp(join(tmpdir(), "ergo-lsp-"));
    try {
      const path = join(dir, "test." + ext);
      await writeFile(path, bad);
      expect(await fileDiagnostics(path, dir)).toMatch(/1:\d+ error/);
      await writeFile(path, good);
      expect(await fileDiagnostics(path, dir)).toContain(
        "No errors or warnings",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
  35000,
);
