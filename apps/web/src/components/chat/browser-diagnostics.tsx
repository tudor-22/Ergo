"use client";
import { useState, useEffect, useCallback } from "react";
import { download, request, type Payload } from "./workspace-client";

type Row = {
  id: number;
  status?: number;
  method: string;
  url: string;
  ms?: number;
  error?: string;
  bytes?: number;
  mime?: string;
};
type Trace = {
  status: string;
  events: number;
  longTasks: number;
  elapsedMs: number;
  truncated: boolean;
  milliseconds: Record<string, number>;
};
type Audit = {
  url: string;
  scores: Record<string, number | null>;
  findings: string[];
  metrics: string[];
  warnings: string[];
};
const tabs = ["Console", "Network", "Performance", "Lighthouse"] as const;

export function BrowserDiagnostics({
  id,
  logs,
}: {
  id: string;
  logs?: string;
}) {
  const [tab, choose] = useState<(typeof tabs)[number]>("Console");
  const [rows, setRows] = useState<Row[]>([]);
  const [trace, setTrace] = useState<Trace>();
  const [audit, setAudit] = useState<Audit>();
  const [filter, setFilter] = useState("");
  const [body, setBody] = useState<{ id: number; text: string }>();
  const [busy, setBusy] = useState("");
  const [error, fail] = useState("");
  const run = useCallback(
    async (op: string, params: Payload = {}) => {
      setBusy(op);
      fail("");
      try {
        const result = await request<Payload>(
          { action: "browser", op, ...params },
          "?chat=" + id,
        );
        if (result.closed) throw Error("Open a page first.");
        if (op === "lighthouse") setAudit(result as Audit);
        if (op === "network") setRows(result.rows as Row[]);
        if (op === "response")
          setBody({
            id: Number(params.requestId),
            text: String(result.text) + (result.truncated ? "…" : ""),
          });
        if (op === "trace") {
          if (params.mode === "export") download("Ergo-trace.json", result);
          else setTrace(result as Trace);
        }
      } catch (e) {
        fail(e instanceof Error ? e.message : "Diagnostics unavailable");
      } finally {
        setBusy("");
      }
    },
    [id],
  );
  const active = !!logs;
  const running = trace?.status === "recording" || trace?.status === "stopping";
  useEffect(() => {
    if (!active || busy || error) return;
    const timer = window.setTimeout(
      () => {
        if (tab === "Network") void run("network");
        if (tab === "Performance" && (!trace || running))
          void run("trace", { mode: "status" });
      },
      (tab === "Network" && !rows.length) || (tab === "Performance" && !trace)
        ? 150
        : 1800,
    );
    return () => clearTimeout(timer);
  }, [tab, run, trace, running, rows.length, busy, error, active]);
  return (
    <section className="ew-diagnostics">
      <div className="ew-diag-tabs">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={t === tab}
            onClick={() => {
              choose(t);
              fail("");
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {!logs ? (
        <p>No browser session.</p>
      ) : (
        <>
          {error && <p role="alert">{error}</p>}
          {tab === "Console" && <pre aria-label="Browser console">{logs}</pre>}
          {tab === "Network" && (
            <>
              <div className="ew-diag-tools">
                <input
                  placeholder="Filter requests"
                  aria-label="Filter requests"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
                <button disabled={!!busy} onClick={() => run("network")}>
                  Refresh
                </button>
              </div>
              {!rows.length && <p>Reload the page to capture requests.</p>}
              {rows
                .filter((r) =>
                  (r.method + " " + r.url + " " + (r.status ?? r.error ?? ""))
                    .toLowerCase()
                    .includes(filter.toLowerCase()),
                )
                .map((r) => (
                  <details key={r.id}>
                    <summary>
                      <b>
                        {r.status ?? (r.error ? "Failed" : "…")} {r.method}
                      </b>{" "}
                      <span title={r.url}>{r.url}</span>{" "}
                      {r.ms !== undefined ? r.ms + " ms" : ""}
                    </summary>
                    <pre>{JSON.stringify(r, null, 2)}</pre>
                    <button
                      disabled={!!busy}
                      onClick={() =>
                        body?.id === r.id
                          ? setBody(undefined)
                          : run("response", { requestId: r.id })
                      }
                    >
                      {body?.id === r.id
                        ? "Hide preview"
                        : "Preview text response"}
                    </button>
                    {body?.id === r.id && <pre>{body.text}</pre>}
                  </details>
                ))}
            </>
          )}
          {tab === "Performance" && (
            <>
              <div className="ew-diag-tools">
                <button
                  className="ew-primary"
                  disabled={!!busy || !trace || trace.status === "stopping"}
                  onClick={() =>
                    run("trace", { mode: running ? "stop" : "start" })
                  }
                >
                  {running ? "Stop trace" : "Start trace"}
                </button>
                {!!trace?.events && !running && (
                  <button
                    disabled={!!busy}
                    onClick={() => run("trace", { mode: "export" })}
                  >
                    Save trace
                  </button>
                )}
              </div>
              {running ? (
                <p>Recording browser activity for up to 30 seconds…</p>
              ) : trace?.events ? (
                <>
                  <p>
                    {trace.events} events · {trace.elapsedMs} ms ·{" "}
                    {trace.longTasks} tasks over 50 ms{" "}
                    {trace.truncated ? " · Partial trace" : ""}
                  </p>
                  {Object.entries(trace.milliseconds).map(([key, value]) => (
                    <p key={key}>
                      {key} · {value} ms
                    </p>
                  ))}
                </>
              ) : (
                <p>
                  Record an interaction or reload to inspect rendering and
                  script time.
                </p>
              )}
            </>
          )}
          {tab === "Lighthouse" && (
            <>
              <div className="ew-diag-tools">
                <button
                  className="ew-primary"
                  disabled={!!busy}
                  onClick={() => run("lighthouse")}
                >
                  {busy === "lighthouse" ? "Auditing…" : "Run audit"}
                </button>
                {audit && (
                  <button onClick={() => download("Ergo-audit.json", audit)}>
                    Save results
                  </button>
                )}
              </div>
              <p>
                Tests the current web address in a fresh mobile session without
                your cookies.
              </p>
              {audit && (
                <>
                  <p>{audit.url}</p>
                  <div className="ew-scores">
                    {Object.entries(audit.scores).map(([key, value]) => (
                      <span key={key}>
                        <b>{value ?? "—"}</b> {key.replace("-", " ")}
                      </span>
                    ))}
                  </div>
                  {[...audit.warnings, ...audit.metrics, ...audit.findings].map(
                    (item, i) => (
                      <p key={i}>{item}</p>
                    ),
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
