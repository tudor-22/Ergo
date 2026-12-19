import type { Cdp, CdpEvent } from "./cdp";
import { ToolError } from "../workspace";

type RequestRow = {
  id: number;
  method: string;
  url: string;
  type: string;
  status?: number;
  protocol?: string;
  requestHeaders: Record<string, string>;
  responseHeaders?: Record<string, string>;
  mime?: string;
  bytes?: number;
  ms?: number;
  error?: string;
  cached?: boolean;
  timing?: Record<string, number>;
  redirected?: boolean;
};
type Entry = {
  session: string;
  requestId: string;
  start: number;
  row: RequestRow;
};
function headers(input: Record<string, string> = {}) {
  return Object.fromEntries(
    Object.entries(input)
      .filter(([name]) =>
        /^(accept|content-type|content-length|content-encoding|cache-control|vary|last-modified|expires|accept-encoding)$/i.test(
          name,
        ),
      )
      .map(([name, v]) => [name, String(v).slice(0, 256)]),
  );
}
function cleanUrl(url: string) {
  const parsed = URL.parse(url);
  if (!parsed || !["http:", "https:"].includes(parsed.protocol)) return;
  return (parsed.origin + parsed.pathname).slice(0, 500);
}
export class NetworkLog {
  private next = 1;
  private entries: Entry[] = [];
  clear() {
    this.entries = [];
  }
  list(session: string) {
    return this.entries.filter((e) => e.session === session).map((e) => e.row);
  }
  event({ sessionId, method, params: p }: CdpEvent) {
    if (!sessionId || !method.startsWith("Network.") || !p.requestId) return;
    let old: Entry | undefined;
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      if (e.session === sessionId && e.requestId === p.requestId) {
        old = e;
        break;
      }
    }
    if (method === "Network.requestWillBeSent") {
      if (old && p.redirectResponse) {
        Object.assign(old.row, {
          status: p.redirectResponse.status,
          redirected: true,
          ms: Math.round(1000 * (p.timestamp - old.start)),
        });
      }
      const url = cleanUrl(p.request.url);
      if (!url) return;
      this.entries.push({
        session: sessionId,
        requestId: p.requestId,
        start: p.timestamp,
        row: {
          id: this.next++,
          url,
          method: p.request.method,
          type: p.type || "Other",
          requestHeaders: headers(p.request.headers),
        },
      });
      if (this.entries.length > 150) this.entries.shift();
    } else if (old) {
      const row = old.row;
      if (method === "Network.responseReceived") {
        const r = p.response,
          t = r.timing;
        Object.assign(row, {
          status: r.status,
          protocol: r.protocol,
          mime: r.mimeType,
          responseHeaders: headers(r.headers),
          cached: !!(r.fromDiskCache || r.fromServiceWorker || row.cached),
        });
        if (t) {
          const span = (a: number, b: number) =>
            a < 0 || b < 0 ? 0 : Math.round(b - a);
          row.timing = {
            dns: span(t.dnsStart, t.dnsEnd),
            connect: span(t.connectStart, t.connectEnd),
            tls: span(t.sslStart, t.sslEnd),
            wait: span(t.sendEnd, t.receiveHeadersEnd),
          };
        }
      } else if (method === "Network.requestServedFromCache") row.cached = true;
      else if (
        method === "Network.loadingFailed" ||
        method === "Network.loadingFinished"
      ) {
        row.ms = Math.round(1000 * (p.timestamp - old.start));
        row.bytes = p.encodedDataLength;
        row.error = p.errorText;
      }
    }
  }
  async preview(client: Cdp, session: string, id: number) {
    const entry = this.entries.find(
      (e) => e.session === session && e.row.id === id,
    );
    if (
      !entry ||
      entry.row.redirected ||
      !/^(text\/|application\/(?:json|javascript|xml)|.*\+json)/i.test(
        entry.row.mime ?? "",
      ) ||
      (entry.row.bytes ?? Infinity) > 512000
    )
      throw new ToolError("Select a completed text response under 500 KB.");
    const { body, base64Encoded } = await client.send(
      "Network.getResponseBody",
      { requestId: entry.requestId },
      session,
    );
    const text = base64Encoded
      ? Buffer.from(body, "base64").toString("utf8")
      : body;
    return {
      text: text
        .slice(0, 8192)
        .replace(
          /(["']?(?:password|secret|authorization|[\w-]*token|api[_-]?key|cookie)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\n,;&}]+)/gi,
          "$1[hidden]",
        ),
      truncated: text.length > 8192,
    };
  }
}

type Sample = {
  name: string;
  cat: string;
  ph: string;
  ts: number;
  dur: number;
  pid: number;
  tid: number;
};
export class TraceRecorder {
  private events: Sample[] = [];
  private status: "idle" | "starting" | "recording" | "stopping" = "idle";
  private timer?: NodeJS.Timeout;
  private finish?: () => void;
  private truncated = false;
  private started = 0;
  private elapsed = 0;
  reset() {
    clearTimeout(this.timer);
    this.finish?.();
    this.events = [];
    this.status = "idle";
    this.truncated = false;
    this.elapsed = 0;
  }
  event({ method, params }: CdpEvent) {
    if (this.status === "idle") return;
    if (method === "Tracing.tracingComplete") this.finish?.();
    if (method !== "Tracing.dataCollected") return;
    for (const { name, cat, ph, ts, dur, pid, tid } of params.value) {
      if (this.events.length >= 50000) {
        this.truncated = true;
        break;
      }
      if (ph === "X") this.events.push({ name, cat, ph, ts, dur, pid, tid });
    }
  }
  summary() {
    const totals: Record<string, number> = {};
    let longTasks = 0;
    for (const { name, dur } of this.events) {
      if (name === "RunTask" && dur >= 50000) longTasks++;
      if (
        [
          "RunTask",
          "Layout",
          "Paint",
          "EvaluateScript",
          "FunctionCall",
          "UpdateLayoutTree",
          "ParseHTML",
        ].includes(name)
      )
        totals[name] = (totals[name] ?? 0) + dur;
    }
    return {
      status: this.status,
      elapsedMs: this.elapsed,
      events: this.events.length,
      longTasks,
      truncated: this.truncated,
      milliseconds: Object.fromEntries(
        Object.entries(totals).map(([k, v]) => [k, Math.round(v / 100) / 10]),
      ),
    };
  }
  async run(client: Cdp, action: "start" | "stop" | "status" | "export") {
    if (action === "status") return this.summary();
    if (action === "export") return { traceEvents: this.events };
    if (action === "start") {
      if (this.status !== "idle")
        throw new ToolError("A trace is already in progress.");
      this.reset();
      this.status = "starting";
      try {
        await client.send("Tracing.start", {
          transferMode: "ReportEvents",
          categories:
            "-*,devtools.timeline,disabled-by-default-devtools.timeline,toplevel,v8",
        });
        this.started = Date.now();
        this.status = "recording";
        this.timer = setTimeout(
          () => void this.run(client, "stop").catch(() => {}),
          30000,
        );
        this.timer.unref();
      } catch (e) {
        this.reset();
        throw e;
      }
    } else {
      if (this.status !== "recording")
        throw new ToolError("Start a trace first.");
      clearTimeout(this.timer);
      this.elapsed = Date.now() - this.started;
      this.status = "stopping";
      try {
        await new Promise<void>((resolve, reject) => {
          this.finish = resolve;
          this.timer = setTimeout(
            () =>
              reject(
                new ToolError("Incomplete trace. Try a shorter recording."),
              ),
            15000,
          );
          void client.send("Tracing.end").catch(reject);
        });
      } catch (e) {
        this.truncated = true;
        throw e;
      } finally {
        clearTimeout(this.timer);
        this.finish = undefined;
        this.status = "idle";
      }
    }
    return this.summary();
  }
}

export async function runAudit(url: string, port: number) {
  const { default: lighthouse } = await import("lighthouse");
  const result = await lighthouse(url, {
    port,
    output: "json",
    logLevel: "error",
    maxWaitForLoad: 25000,
    onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
  });
  if (!result || result.lhr.runtimeError)
    throw new ToolError(
      result?.lhr.runtimeError?.message ?? "Lighthouse failed.",
    );
  const { categories, audits, finalDisplayedUrl, runWarnings } = result.lhr;
  return {
    url: cleanUrl(finalDisplayedUrl),
    warnings: runWarnings.map(String),
    scores: Object.fromEntries(
      Object.entries(categories).map(([key, c]) => [
        key,
        c.score === null ? null : Math.round(c.score * 100),
      ]),
    ),
    metrics: [
      "first-contentful-paint",
      "largest-contentful-paint",
      "total-blocking-time",
      "cumulative-layout-shift",
      "speed-index",
    ]
      .map((key) =>
        audits[key]?.displayValue
          ? audits[key].title + " · " + audits[key].displayValue
          : "",
      )
      .filter(Boolean),
    findings: Object.values(audits)
      .filter((a) => a.score !== null && a.score < 0.9)
      .sort((a, b) => Number(a.score) - Number(b.score))
      .slice(0, 15)
      .map((a) => [a.title, a.displayValue].filter(Boolean).join(" · ")),
  };
}
