import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join, relative, isAbsolute, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createMessageConnection,
  StreamMessageReader,
  StreamMessageWriter,
} from "vscode-jsonrpc/node.js";

const resolve = createRequire(import.meta.url).resolve;
const languages: Record<string, string> = {
  ".ts": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".tsx": "typescriptreact",
  ".js": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".jsx": "javascriptreact",
  ".py": "python",
  ".pyi": "python",
};
type Diagnostic = {
  severity?: number;
  code?: number | string;
  message: string;
  range: { start: { line: number; character: number } };
};

// Each check owns a short-lived server. Never carry open buffers across chats.
export async function fileDiagnostics(
  file: string,
  workspace: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const languageId = languages[extname(file).toLowerCase()];
  if (!languageId || signal?.aborted) return;
  try {
    if ((await stat(file)).size > 1_000_000)
      return "Diagnostics skipped for files over 1 MB.";
    const text = await readFile(file, "utf8");
    const rel = relative(workspace, file);
    const root =
      rel.startsWith(".." + sep) || isAbsolute(rel) ? dirname(file) : workspace;
    const rootUri = pathToFileURL(root).href;
    const uri = pathToFileURL(file).href;
    const python = languageId === "python";
    const server = python
      ? resolve("pyright/langserver.index.js")
      : join(
          dirname(resolve("typescript-language-server/package.json")),
          "lib/cli.mjs",
        );
    const initializationOptions = python
      ? {}
      : {
          tsserver: {
            path: resolve("typescript/lib/tsserver.js"),
            disableAutomaticTypingAcquisition: true,
          },
        };
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) =>
        /^(PATH|HOME|LANG|TMP|TEMP|TMPDIR|SystemRoot|USERPROFILE|LOCALAPPDATA)$/i.test(
          key,
        ),
      ),
    );
    const child = spawn(process.execPath, [server, "--stdio"], {
      cwd: root,
      env: { ...env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
      detached: process.platform !== "win32",
    });
    const rpc = createMessageConnection(
      new StreamMessageReader(child.stdout),
      new StreamMessageWriter(child.stdin),
    );
    let deadline: NodeJS.Timeout | undefined;
    let quiet: NodeJS.Timeout | undefined;
    let abort: () => void = () => {};
    try {
      const items = await new Promise<Diagnostic[]>((done, fail) => {
        abort = () => fail(new Error("Check cancelled"));
        deadline = setTimeout(
          () => fail(new Error("Language server timed out")),
          15000,
        );
        signal?.addEventListener("abort", abort, { once: true });
        child.once("error", fail);
        child.once("exit", () =>
          fail(new Error("Language server exited early")),
        );
        rpc.onRequest(
          "workspace/configuration",
          ({ items }: { items: unknown[] }) => items.map(() => ({})),
        );
        rpc.onNotification(
          "textDocument/publishDiagnostics",
          (result: { uri: string; diagnostics: Diagnostic[] }) => {
            if (result.uri !== uri) return;
            clearTimeout(quiet);
            quiet = setTimeout(() => done(result.diagnostics), 450);
          },
        );
        rpc.listen();
        void rpc
          .sendRequest("initialize", {
            processId: process.pid,
            rootUri,
            workspaceFolders: [{ name: "Project", uri: rootUri }],
            capabilities: {
              textDocument: { publishDiagnostics: {} },
              workspace: { configuration: true },
            },
            initializationOptions,
          })
          .then(async () => {
            await rpc.sendNotification("initialized", {});
            await rpc.sendNotification("textDocument/didOpen", {
              textDocument: { uri, text, languageId, version: 1 },
            });
          })
          .catch(fail);
      });
      const issues = items.filter((d) => (d.severity ?? 1) <= 2);
      const title = python ? "Pyright" : "TypeScript";
      return [
        title +
          " · " +
          (issues.length
            ? issues.length + " diagnostics"
            : "No errors or warnings"),
        ...issues.slice(0, 12).map((d) => {
          const { line, character } = d.range.start;
          return (
            line +
            1 +
            ":" +
            (character + 1) +
            " " +
            (d.severity === 2 ? "warning" : "error") +
            " " +
            (d.code ?? "") +
            " " +
            d.message.slice(0, 320)
          );
        }),
      ].join("\n");
    } finally {
      clearTimeout(deadline);
      clearTimeout(quiet);
      signal?.removeEventListener("abort", abort);
      rpc.dispose();
      if (child.pid && process.platform !== "win32") {
        try {
          process.kill(-child.pid, "SIGTERM");
        } catch {
          child.kill();
        }
      } else child.kill();
    }
  } catch (e) {
    return (
      "Diagnostics unavailable. " +
      (e instanceof Error ? e.message : "Check failed")
    );
  }
}
