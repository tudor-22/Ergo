"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  RefreshCw,
  Smartphone,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import { BrowserDiagnostics } from "./browser-diagnostics";
import { Globe, Monitor, Terminal as SquareTerminal } from "./menu-symbols";
import { request, type Payload } from "./workspace-client";

type Frame = {
  title: string;
  url: string;
  jpeg: string;
  logs: string;
  overflow: number;
  brokenImages: number;
  width: number;
  height: number;
};
type Props = {
  id: string;
  close: () => void;
  ask: () => void;
  destination: string | null;
  onConsumed: (value: null) => void;
};
const point = (
  event:
    | React.PointerEvent<HTMLImageElement>
    | React.WheelEvent<HTMLImageElement>,
) => {
  const image = event.currentTarget,
    rect = image.getBoundingClientRect();
  return {
    x:
      Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) *
      image.naturalWidth,
    y:
      Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) *
      image.naturalHeight,
  };
};

export function BrowserPanel({ id, close, ask, destination, onConsumed }: Props) {
  const [frame, setFrame] = useState<Frame>();
  const [url, setUrl] = useState("");
  const [mobile, setMobile] = useState(false);
  const [expanded, expand] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const active = !!frame;
  const [consoleOpen, showConsole] = useState(false);
  const [error, fail] = useState("");
  const [pending, setPending] = useState(false);
  const editing = useRef(false);
  const press = useRef<{ x: number; y: number } | null>(null);
  const chain = useRef(Promise.resolve());
  const count = useRef(0);
  const act = useCallback(
    (op: string, options: Payload = {}) => {
      if (op === "frame" && count.current) return;
      count.current++;
      if (op !== "frame") setPending(true);
      chain.current = chain.current.then(async () => {
        try {
          const result = await request<Frame | { closed: true }>(
            { action: "browser", op, ...options },
            "?chat=" + id,
          );
          if ("closed" in result) {
            setFrame(undefined);
            return;
          }
          setFrame(result);
          if (op !== "frame") fail("");
          if (!editing.current) setUrl(result.url);
        } catch (e) {
          if (op !== "frame")
            fail(
              e instanceof Error
                ? e.message
                : "Could not connect to the browser.",
            );
        } finally {
          count.current--;
          if (!count.current) setPending(false);
        }
      });
    },
    [id],
  );
  // Queue link clicks alongside address-bar navigation. Consume each click
  // once so reopening a hidden panel keeps the current page and history.
  useEffect(() => {
    if (!destination) return;
    const timer = window.setTimeout(() => {
      editing.current = false;
      setUrl(destination);
      act("open", { url: destination });
      onConsumed(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [act, destination, onConsumed]);
  useEffect(() => {
    const initial = window.setTimeout(() => act("frame"), 0);
    const timer = setInterval(() => {
      if (!document.hidden) act("frame");
    }, 850);
    return () => {
      window.clearTimeout(initial);
      clearInterval(timer);
    };
  }, [act]);
  // Resize the actual browser viewport so media queries, screenshots and
  // pointer coordinates all agree. Keep explicit phone emulation opt-in.
  useEffect(() => {
    const pane = page.current;
    if (!active || !pane) return;
    if (mobile) {
      const timer = window.setTimeout(() => act("resize", { width: 390, height: 844 }), 0);
      return () => window.clearTimeout(timer);
    }
    let timer: number;
    let last = "";
    const observer = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width,
        h = entry.contentRect.height;
      if (!w || !h) return;
      const scale = Math.min(1, 4096 / w, 3072 / h);
      const width = Math.max(100, Math.round(w * scale)),
        height = Math.max(80, Math.round(h * scale));
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (last === width + "x" + height) return;
        last = width + "x" + height;
        act("resize", { width, height });
      }, 110);
    });
    observer.observe(pane);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [active, mobile, act]);
  const source = frame ? "data:image/jpeg;base64," + frame.jpeg : "";
  return (
    <aside
      className="ew-panel ew-browser"
      data-expanded={expanded}
      aria-label="Browser preview"
    >
      <header>
        <Globe />
        <span>{frame?.title || "Browser preview"}</span>
        <div />
        <button
          aria-label="Fit to panel"
          aria-pressed={!mobile}
          title="Fit to panel"
          disabled={!frame}
          onClick={() => {
            setMobile(false);
            if (!mobile && page.current)
              act("resize", {
                width: Math.min(4096, page.current.clientWidth),
                height: Math.min(3072, page.current.clientHeight),
              });
          }}
        >
          <Monitor />
        </button>
        <button
          aria-label="Mobile viewport"
          title="Mobile viewport"
          disabled={!frame}
          aria-pressed={mobile}
          onClick={() => setMobile(!mobile)}
        >
          <Smartphone />
        </button>
        <button
          aria-label="Save screenshot"
          title="Save screenshot"
          disabled={!frame}
          onClick={() => {
            const link = document.createElement("a");
            link.download = "Ergo-preview.jpg";
            link.href = source;
            link.click();
          }}
        >
          <Camera />
        </button>
        <button
          aria-label="Console"
          title="Console"
          aria-expanded={consoleOpen}
          onClick={() => showConsole(!consoleOpen)}
        >
          <SquareTerminal />
        </button>
        <button
          aria-label={expanded ? "Restore split view" : "Expand browser"}
          title={expanded ? "Restore split view" : "Expand browser"}
          onClick={() => expand(!expanded)}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button aria-label="Close panel" onClick={close}>
          <X />
        </button>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          editing.current = false;
          if (url === frame?.url) act("reload");
          else act("open", { url });
        }}
      >
        <button
          type="button"
          aria-label="Back"
          disabled={!frame}
          onClick={() => act("back")}
        >
          <ArrowLeft />
        </button>
        <button
          type="button"
          aria-label="Forward"
          disabled={!frame}
          onClick={() => act("forward")}
        >
          <ArrowRight />
        </button>
        <button
          type="button"
          aria-label="Reload"
          disabled={!frame || pending}
          onClick={() => act("reload")}
        >
          <RefreshCw />
        </button>
        <input
          aria-label="Web address"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          inputMode="url"
          placeholder="Website or local address"
          value={url}
          onFocus={(event) => {
            editing.current = true;
            event.currentTarget.select();
          }}
          onBlur={() => {
            editing.current = false;
          }}
          onChange={(e) => {
            editing.current = true;
            setUrl(e.target.value);
          }}
        />
        <button type="submit" disabled={!url || pending}>
          Go
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      <div ref={page} className="ew-browser-page">
        {!frame ? (
          <div>
            <Globe />
            <h3>{pending ? "Opening page…" : "Browse with Ergo"}</h3>
            <p>
              Enter a website or local address above. You can ask Ergo to read
              and interact with the page here.
            </p>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            draggable={false}
            alt="Live browser preview"
            src={source}
            tabIndex={0}
            onPointerDown={(e) => {
              e.currentTarget.focus();
              e.currentTarget.setPointerCapture(e.pointerId);
              press.current = point(e);
            }}
            onPointerUp={(e) => {
              const from = press.current;
              press.current = null;
              if (!from) return;
              const to = point(e);
              act("point", {
                ...from,
                ...(Math.hypot(to.x - from.x, to.y - from.y) > 5 ? { to } : {}),
              });
            }}
            onPointerCancel={() => {
              press.current = null;
            }}
            onWheel={(e) => {
              if (e.deltaY)
                act("point", {
                  ...point(e),
                  delta: Math.max(-2400, Math.min(2400, e.deltaY)),
                });
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") e.stopPropagation();
              if (e.ctrlKey || e.metaKey || e.altKey || e.key === "Tab") return;
              if (
                e.key.length === 1 ||
                /^(Arrow\w+|Enter|Escape|Backspace|Delete|Home|End)$/.test(
                  e.key,
                )
              ) {
                e.preventDefault();
                act("key", { key: e.key });
              }
            }}
          />
        )}
      </div>
      {frame && (
        <footer>
          <span>
            {frame.width} × {frame.height}
          </span>
          <button
            className="ew-ask-page"
            title="Draft a request about the current page"
            onClick={ask}
          >
            Ask Ergo
          </button>
          <button
            title="Show diagnostics"
            onClick={() => showConsole(!consoleOpen)}
          >
            {frame.overflow ? frame.overflow + "px overflow · " : ""}
            {frame.brokenImages
              ? frame.brokenImages + " missing images · "
              : ""}
            Diagnostics
          </button>
          <button
            onClick={() => {
              act("close");
              setUrl("");
            }}
          >
            End session
          </button>
        </footer>
      )}
      {consoleOpen && (
        <BrowserDiagnostics key={String(active)} id={id} logs={frame?.logs} />
      )}
    </aside>
  );
}
