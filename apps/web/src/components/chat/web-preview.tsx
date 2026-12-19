"use client";
import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { Maximize2, Minimize2, RefreshCw, X } from "lucide-react";
import { CodeRunner } from "./code-runner";
import styles from "./tool-cards.module.css";

export type WebFile = { name: string; text: string };
export const webPage = (name: string) => /\.(html?|svg)$/i.test(name);
export const webAsset = (name: string) => /\.(html?|svg|css|m?js)$/i.test(name);

// Resolve only sibling stylesheets and scripts already provided in this file set.
// Never fetch URLs or arbitrary paths from the parent window.
export function inlineAssets(page: WebFile, files: WebFile[]) {
  const asset = (name: string) => {
    const matches = files.filter(
      (file) => file.name === name.replace(/^\.\//, ""),
    );
    return matches.length === 1 ? matches[0] : null;
  };
  return page.text
    .replace(
      /<link\b[^>]*?\bhref\s*=\s*["']([^"']+\.css)["'][^>]*>/gi,
      (tag, name) => {
        const css = asset(name);
        return css
          ? "<style>" + css.text.replace(/<\/style/gi, "<\\/style") + "</style>"
          : tag;
      },
    )
    .replace(
      /<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+\.m?js)["']([^>]*)>\s*<\/script>/gi,
      (tag, before, name, after) => {
        const js = asset(name);
        return js
          ? "<script " +
              before +
              after +
              ">" +
              js.text.replace(/<\/script/gi, "<\\/script") +
              "</script>"
          : tag;
      },
    );
}

export function WebPreview({
  files,
  close,
}: {
  files: WebFile[];
  close: () => void;
}) {
  const pages = files.filter((file) => webPage(file.name));
  const [selected, select] = useState(0);
  const [expanded, expand] = useState(false);
  const [version, reload] = useState(0);
  const current = pages[selected] ?? pages[0];
  useEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        expand(false);
      }
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [expanded]);
  if (!current) return <p role="alert">No HTML or SVG file available.</p>;
  const view = (
    <section
      className={styles.preview}
      aria-label="Web preview"
      data-expanded={expanded}
    >
      <header>
        {pages.length > 1 ? (
          <select
            aria-label="Preview file"
            value={selected}
            onChange={(e) => select(Number(e.target.value))}
          >
            {pages.map((page, i) => (
              <option value={i} key={i}>
                {page.name}
              </option>
            ))}
          </select>
        ) : (
          <span>{current.name}</span>
        )}
        <button
          type="button"
          aria-label="Reload preview"
          onClick={() => reload(version + 1)}
        >
          <RefreshCw />
        </button>
        <button
          type="button"
          aria-label={expanded ? "Shrink preview" : "Expand preview"}
          onClick={() => expand(!expanded)}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button type="button" aria-label="Close preview" onClick={close}>
          <X />
        </button>
      </header>
      <CodeRunner
        key={selected + "-" + version}
        kind={/\.svg$/i.test(current.name) ? "svg" : "html"}
        code={inlineAssets(current, files)}
        fill
      />
    </section>
  );
  return expanded ? createPortal(view, document.body) : view;
}

export function AttachmentPreview({
  files,
}: {
  files: { filename: string; id: string }[];
}) {
  const [source, set] = useState<WebFile[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  if (!files.some((f) => webPage(f.filename))) return null;
  async function load() {
    wait(true);
    fail("");
    try {
      set(
        await Promise.all(
          files
            .filter((f) => webAsset(f.filename))
            .map(async (f) => {
              const r = await fetch(
                "/api/attachments/" + encodeURIComponent(f.id),
              );
              if (!r.ok) throw Error();
              return { name: f.filename, text: await r.text() };
            }),
        ),
      );
    } catch {
      fail("Could not load the attached page.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className={styles.attached}>
      {source.length ? (
        <WebPreview files={source} close={() => set([])} />
      ) : (
        <button
          type="button"
          disabled={busy}
          className={styles.action}
          onClick={() => void load()}
        >
          {busy ? "Loading…" : "Preview"}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
