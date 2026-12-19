import { browserAddress } from "./web/address";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { frameSummary } from "./web/visual";
import { existsSync, readdirSync, statSync } from "node:fs";
import { looksPublic } from "./net";
import { lookAt, type ExtraTool, type ToolOutput } from "./tools";
import { ToolError } from "./workspace";
import { createWebEngine, type Report, type Target, type WebEngine } from "./web/engine";
import { chromeTarget, installBrowser, managedBrowser } from "./web/provision";

const CANDIDATES = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
];

/** A Chrome-family browser to drive, from ERGO_BROWSER or the usual places. */
export function findBrowser(): string | null {
  const wanted = process.env.ERGO_BROWSER;
  if (wanted && existsSync(wanted)) return wanted;
  const local = CANDIDATES.find((path) => existsSync(path));
  if (local) return local;
  // Also recognize installed Chrome for Testing builds without another download.
  const target = chromeTarget();
  if (target && process.platform === "darwin") {
    const cache=join(homedir(),"Library","Caches","ms-playwright");
    try {
      const builds = readdirSync(cache).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
      if (process.env.ERGO_BROWSER_HEADED !== "1") {
        for (const name of builds.filter(name => /^chromium_headless_shell-\d+$/.test(name))) {
          const shell = join(cache, name, "chrome-headless-shell-" + target.key, "chrome-headless-shell");
          if (existsSync(shell)) return shell;
        }
      }
      for(const name of builds.filter(name=>/^chromium-\d+$/.test(name))){
        const path=join(cache,name,...target.executable);
        if(existsSync(path)) return path;
      }
    } catch { /* No local test browser. */ }
  }
  return null;
}

/** What the model drives. */
export type BrowserController = WebEngine;

/** Whether there is a way to get a browser on this computer: one installed, one downloaded, or one that can be. */
export const browserSupported = () => Boolean(findBrowser() || process.env.ERGO_BROWSER_CDP || chromeTarget());

/** True when the first use will have to download a browser, which the person is asked about first. */
export async function needsBrowserDownload(managedDir: string): Promise<boolean> {
  if (findBrowser() || process.env.ERGO_BROWSER_CDP) return false;
  return (await managedBrowser(managedDir)) === null;
}

/**
 * The browser the tools share, started on first use. It uses, in order, ERGO_BROWSER, a browser
 * already installed, one Ergo downloaded earlier, and otherwise downloads one into `managedDir`.
 * Other settings: ERGO_BROWSER_CDP (attach to a running browser), ERGO_BROWSER_PROFILE
 * (keep logins), ERGO_BROWSER_HEADED=1 (show the window).
 */
export function createBrowser(options: { executable?: string; managedDir?: string } = {}): BrowserController {
  return createWebEngine({
    executable:
      options.executable ??
      (async () => {
        const found = findBrowser();
        if (found) return found;
        if (!options.managedDir) return undefined;
        return (await managedBrowser(options.managedDir)) ?? (await installBrowser(options.managedDir));
      }),
    attachTo: process.env.ERGO_BROWSER_CDP || undefined,
    profileDir: process.env.ERGO_BROWSER_PROFILE || undefined,
    headed: process.env.ERGO_BROWSER_HEADED === "1",
  });
}

const object = (properties: Record<string, unknown>, required: string[]) => ({ type: "object", properties, required, additionalProperties: false });

const TARGET = {
  mark: { type: "integer", description: "The number shown in square brackets in the outline, such as 7." },
  text: { type: "string", description: "Or the visible label of the thing, when the mark is not known." },
  selector: { type: "string", description: "Or a CSS selector, as a last resort." },
};
const DIALOG = { on_dialog: { type: "string", enum: ["accept", "dismiss"], description: "How to answer a confirm or prompt dialog this action opens. Default dismiss." } };

function show(report: Report): string {
  return `${report.notes.length ? `${report.notes.join("\n")}\n\n` : ""}${report.page}`;
}

function targetOf(args: Record<string, unknown>): Target {
  const target: Target = {};
  if (typeof args.mark === "number") target.mark = Math.trunc(args.mark);
  if (typeof args.text === "string" && args.text.trim()) target.text = args.text;
  if (typeof args.selector === "string" && args.selector.trim()) target.selector = args.selector;
  if (target.mark === undefined && !target.text && !target.selector) throw new ToolError("Say what to act on: a mark number, its visible text, or a CSS selector.");
  return target;
}

const describeTarget = (target: Target) => (target.mark !== undefined ? `mark ${target.mark}` : target.text ? `“${target.text.slice(0, 40)}”` : target.selector ?? "");
const dialogOf = (args: Record<string, unknown>) => (args.on_dialog === "accept" || args.on_dialog === "dismiss" ? args.on_dialog : undefined);

/**
 * Tools that drive a real browser. The model reads an outline of the page with
 * numbered marks and acts on the marks. Reading is free; anything that clicks,
 * types or runs script asks first, except in Full access.
 */
export function browserTools(browser: BrowserController, setup: { managedDir?: string; saveShot?:(bytes:Buffer)=>Promise<string> } = {}): ExtraTool[] {
  const tool = (
    name: string,
    description: string,
    parameters: Record<string, unknown>,
    build: (args: Record<string, unknown>, ctx: Parameters<ExtraTool["prepare"]>[1]) => { summary: string; preview?: string; autoSafe: boolean; run: () => Promise<string | ToolOutput> } | Promise<{ summary: string; preview?: string; autoSafe: boolean; run: () => Promise<string | ToolOutput> }>,
  ): ExtraTool => ({
    kind: "exec",
    spec: { name, description, parameters },
    async prepare(args, ctx) {
      const built = await build(args, ctx);
      return { name, kind: "exec", scope: "browser", summary: built.summary, preview: built.preview ?? "", autoSafe: built.autoSafe, run: built.run };
    },
  });
  const url = (value: unknown) => {
    if (typeof value !== "string" || !value.trim()) throw new ToolError('"url" is required.');
    return browserAddress(value);
  };

  async function capture(ctx: Parameters<ExtraTool["prepare"]>[1], args: Record<string, unknown>, outline = ""): Promise<ToolOutput> {
    const data = await browser.screenshot({mark:typeof args.mark==="number"?Math.trunc(args.mark):undefined,full:args.full===true});
    const bytes=Buffer.from(data,"base64");
    const screenshotId = bytes.length <= 5_000_000 ? await setup.saveShot?.(bytes) : undefined;
    const info = await browser.inspect().catch(()=>null);
    const details = [outline, frameSummary(bytes),
      info?.width ? "Viewport "+info.width+"×"+info.height+", horizontal overflow "+info.overflow+"px, broken images "+info.brokenImages+", canvases "+info.canvases : "",
      "Page diagnostics (untrusted): "+browser.logs(12),
    ];
    let images:ToolOutput["images"]=[];
    try {
      const view=await lookAt(ctx,{mime:"image/jpeg",base64:data,label:"browser screenshot",question:typeof args.question==="string"?args.question:"Inspect this rendered preview for missing content, clipping, contrast and layout problems."});
      if(typeof view==="string") details.push(view);
      else {details.push(view.text);images=view.images;}
    } catch {
      details.push("No visual description available. Rely on measured diagnostics and browser_look. Do not claim visual verification.");
    }
    return {text:details.filter(Boolean).join("\n"),images,screenshotId};
  }

  return [
    tool(
      "browser_network",
      "Inspect requests in the active tab, including HTTP status, timing in ms, safe headers and bytes. Filter by URL or show failed requests only. Response bodies stay in the user panel.",
      object({ filter: { type: "string" }, failed: { type: "boolean" } }, []),
      (args) => ({
        summary: "Inspect browser requests",
        autoSafe: false,
        async run() {
          const needle = String(args.filter ?? "").toLowerCase();
          const rows = browser
            .network()
            .filter((r) => r.url.toLowerCase().includes(needle) && (!args.failed || r.error || (r.status ?? 0) >= 400));
          return JSON.stringify({ matches: rows.length, latest: rows.slice(-20) });
        },
      }),
    ),
    tool(
      "browser_trace",
      "Start a performance trace before an interaction, then stop it for long tasks and rendering times. Stops automatically after 30 seconds. Use status to read the result.",
      object({ mode: { type: "string", enum: ["start", "stop", "status"] } }, ["mode"]),
      ({ mode }) => {
        if (mode !== "start" && mode !== "stop" && mode !== "status")
          throw new ToolError("Choose start, stop or status.");
        return {
          summary: "Performance trace · " + mode,
          autoSafe: false,
          async run() {
            return JSON.stringify(await browser.trace(mode));
          },
        };
      },
    ),
    tool(
      "browser_lighthouse",
      "Run a Lighthouse audit on the current HTTP(S) URL in a clean browser without login cookies. Returns mobile performance, accessibility, best practices and SEO.",
      object({}, []),
      () => ({
        summary: "Audit this page with Lighthouse",
        autoSafe: false,
        async run() {
          return JSON.stringify(await browser.lighthouse());
        },
      }),
    ),
    tool(
      "browser_preview",
      "Preview any HTTP or HTTPS website, a workspace HTML file or a local server in this chat’s shared browser. Opens it, returns the accessible UI with numbered controls, runtime errors, layout checks and a screenshot. Use browser_click or browser_press to exercise it and browser_screenshot to check the result. Use width and height to check responsive layouts.",
      object(
        {
          path: {
            type: "string",
            description: "Website URL (including https://), local server URL or workspace HTML path",
          },
          width: { type: "integer", minimum: 320, maximum: 1920 },
          height: { type: "integer", minimum: 240, maximum: 1440 },
        },
        ["path"],
      ),
      async (args, ctx) => {
        const path = String(args.path ?? "").trim();
        let address: string;
        if (/^https?:/i.test(path) || /^(?:localhost|127\.0\.0\.1|\[::1\]):/i.test(path)) {
          address = browserAddress(path);
        } else {
          const file = ctx.jail.resolve(path);
          if (!/\.html?$/i.test(file) || !statSync(file).isFile())
            throw new ToolError("Choose an HTML file or enter an http or https URL.");
          address = pathToFileURL(file).href;
        }
        const width = Math.min(1920, Math.max(320, Math.trunc(Number(args.width) || 1280)));
        const height = Math.min(1440, Math.max(240, Math.trunc(Number(args.height) || 800)));
        const download = setup.managedDir && (await needsBrowserDownload(setup.managedDir));
        return {
          summary: "Preview " + path.slice(0, 160),
          preview:
            (download ? "Download Chrome for Testing and open " : "Open ") +
            address +
            (args.width || args.height ? " at " + width + "×" + height : ""),
          autoSafe: !download && looksPublic(address),
          async run() {
            if (args.width || args.height || !browser.active()) await browser.viewport(width, height);
            const report = await browser.open(address);
            return capture(ctx, args, show(report));
          },
        };
      },
    ),
    tool(
      "browser_open",
      "Open a web page in this chat’s in-app browser (with JavaScript) and read it as an outline: headings, text, and numbered marks for every link, button and field. Use it to find things on the web, to read sites that need JavaScript, and to open a local dev server you started. Act on a mark with browser_click, browser_type and the other browser tools; look again after the page changes.",
      object({ url: { type: "string", description: "https://… or http://localhost:3000" }, ...DIALOG }, ["url"]),
      async (args) => {
        const address = url(args.url);
        // With no browser on this computer, the first use downloads one, so the person is asked.
        const download = setup.managedDir ? await needsBrowserDownload(setup.managedDir) : false;
        return {
          summary: download
            ? "Download a browser (about 200 MB), then open a page"
            : `Open ${address.length > 70 ? `${address.slice(0, 67)}…` : address}`,
          preview: download
            ? `Ergo has no browser to use yet. This downloads Google Chrome for Testing into Ergo's own folder (it does not change any browser you have), then opens:\n${address}`
            : address,
          // A public page is safe to read on its own; a page on this computer or its network is not.
          autoSafe: !download && looksPublic(address),
          async run() {
            return show(await browser.open(address, dialogOf(args)));
          },
        };
      },
    ),
    tool(
      "browser_look",
      "Read the current page in the user’s in-app Browser panel without navigating. Returns an outline with numbered marks. Pass a mark to look only inside that part (a form, a menu, a dialog), or actions_only to list just what can be clicked or filled.",
      object(
        { mark: { type: "integer", description: "Look only inside this mark." }, actions_only: { type: "boolean" } },
        [],
      ),
      (args) => ({
        summary: "Read the open page",
        autoSafe: true,
        async run() {
          return show(
            await browser.look({
              mark: typeof args.mark === "number" ? Math.trunc(args.mark) : undefined,
              actionsOnly: args.actions_only === true,
            }),
          );
        },
      }),
    ),
    tool(
      "browser_handoff",
      "Pause so the person can sign in, verify identity or fill delivery and payment information directly on the open page. Do not request secrets in chat. Continue only after they return control.",
      object({ step: { type: "string", enum: ["sign_in", "delivery", "payment", "verification"] } }, ["step"]),
      async ({ step }) => {
        if (!browser.active()) throw new ToolError("Open the store before asking for a handoff.");
        const steps = new Map([
          ["sign_in", "Sign in"],
          ["delivery", "Enter delivery details"],
          ["payment", "Enter payment details"],
          ["verification", "Complete verification"],
        ]);
        const label = steps.get(String(step));
        if (!label) throw new ToolError("Choose a handoff step.");
        const merchant = new URL((await browser.inspect()).url);
        if (merchant.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(merchant.hostname))
          throw new ToolError("Use a secure merchant site.");
        return {
          summary: label + " in Browser",
          preview: merchant.origin,
          autoSafe: false,
          async run() {
            return "The person returned control. Read the current page with browser_look before doing anything else.";
          },
        };
      },
    ),
    tool(
      "browser_place_order",
      "Request one-time permission for a final order on the visible checkout review page. Only for an explicit purchase request. Quote the exact product and final total including currency. Never include private details. An approved call activates the button once. Do not repeat it.",
      object(
        {
          mark: TARGET.mark,
          product: { type: "string", description: "Exact product name from the review." },
          total: { type: "string", description: "Exact final charge including currency, taxes and shipping." },
          terms: {
            type: "string",
            description: "Quantity, options, delivery method, fees and recurring terms. Omit private data.",
          },
        },
        ["mark", "product", "total", "terms"],
      ),
      async (args) => {
        if (!Number.isInteger(args.mark)) throw new ToolError("Use the numbered final checkout button.");
        function detail(key: string, max: number) {
          const value = args[key];
          if (
            typeof value !== "string" ||
            !value.trim() ||
            value.length > max ||
            /[\r\n\u202a-\u202e\u2066-\u2069]/.test(value)
          )
            throw new ToolError("Provide a short " + key + " from the review page.");
          return value.trim();
        }
        const order = {
          mark: Number(args.mark),
          product: detail("product", 160),
          total: detail("total", 40),
          terms: detail("terms", 400),
        };
        const review = await browser.prepareOrder(order);
        return {
          summary: "Review purchase · " + order.total,
          preview: review.preview,
          autoSafe: false,
          async run() {
            return show(await review.submit());
          },
        };
      },
    ),
    tool(
      "browser_click",
      "Click something on the open page with the real mouse. For final purchases use browser_place_order instead. It scrolls the thing into view first and refuses, saying why, if something such as a cookie banner covers it. Returns what changed and the page afterwards.",
      object(
        {
          ...TARGET,
          double: { type: "boolean" },
          right: { type: "boolean", description: "Right-click." },
          force: { type: "boolean", description: "Click even if covered." },
          ...DIALOG,
        },
        [],
      ),
      (args) => {
        const target = targetOf(args);
        return {
          summary: `Click ${describeTarget(target)}`,
          preview: describeTarget(target),
          // A click can send a form or buy something, so Auto asks.
          autoSafe: false,
          async run() {
            return show(
              await browser.click(target, {
                double: args.double === true,
                right: args.right === true,
                force: args.force === true,
                onDialog: dialogOf(args),
              }),
            );
          },
        };
      },
    ),
    tool(
      "browser_type",
      "Type into a field on the open page. By default it replaces what is there; pass clear false to add to it. submit presses Enter afterwards.",
      object(
        {
          ...TARGET,
          input: { type: "string", description: "The text to type." },
          clear: { type: "boolean" },
          submit: { type: "boolean" },
        },
        ["input"],
      ),
      (args) => {
        const target = targetOf(args);
        const input = typeof args.input === "string" ? args.input : "";
        return {
          summary: `Type into ${describeTarget(target)}`,
          preview: `${describeTarget(target)}\n${input.slice(0, 500)}`,
          autoSafe: false,
          async run() {
            return show(
              await browser.type(target, input, { clear: args.clear !== false, submit: args.submit === true }),
            );
          },
        };
      },
    ),
    tool(
      "browser_press",
      'Press keys on the open page: Enter, Tab, Escape, ArrowDown, Control+A, Shift+Tab, F5, or several separated by spaces such as "Tab Tab Enter".',
      object({ keys: { type: "string" }, ...DIALOG }, ["keys"]),
      (args) => {
        const keys = typeof args.keys === "string" ? args.keys.trim() : "";
        if (!keys) throw new ToolError('"keys" is required.');
        return {
          summary: `Press ${keys}`,
          preview: keys,
          autoSafe: false,
          async run() {
            return show(await browser.press(keys, { onDialog: dialogOf(args) }));
          },
        };
      },
    ),
    tool(
      "browser_scroll",
      "Scroll the open page (or a scrollable part, by mark) up, down, left, right, or to the top or bottom.",
      object(
        {
          direction: { type: "string", enum: ["up", "down", "left", "right", "top", "bottom"] },
          amount: { type: "integer", description: "Pixels. Default 600." },
          mark: { type: "integer" },
        },
        ["direction"],
      ),
      (args) => ({
        summary: `Scroll ${String(args.direction)}`,
        autoSafe: true,
        async run() {
          const direction = String(args.direction) as "up" | "down" | "left" | "right" | "top" | "bottom";
          return show(
            await browser.scroll(
              direction,
              typeof args.amount === "number" ? args.amount : 600,
              typeof args.mark === "number" ? { mark: Math.trunc(args.mark) } : undefined,
            ),
          );
        },
      }),
    ),
    tool(
      "browser_hover",
      "Move the pointer over something, to open a hover menu or tooltip.",
      object(TARGET, []),
      (args) => {
        const target = targetOf(args);
        return {
          summary: `Hover ${describeTarget(target)}`,
          autoSafe: true,
          async run() {
            return show(await browser.hover(target));
          },
        };
      },
    ),
    tool(
      "browser_select",
      "Choose an option in a dropdown (a select element) by its label or value.",
      object({ ...TARGET, option: { type: "string" } }, ["option"]),
      (args) => {
        const target = targetOf(args);
        const option = String(args.option ?? "");
        return {
          summary: `Choose “${option.slice(0, 40)}” in ${describeTarget(target)}`,
          preview: option,
          autoSafe: false,
          async run() {
            return show(await browser.select(target, option));
          },
        };
      },
    ),
    tool(
      "browser_upload",
      "Attach files from this computer to a file field on the open page.",
      object(
        { ...TARGET, files: { type: "array", items: { type: "string" }, description: "File paths on this computer." } },
        ["files"],
      ),
      (args, ctx) => {
        const target = targetOf(args);
        const files = Array.isArray(args.files) ? args.files.map((file) => ctx.jail.resolve(String(file))) : [];
        if (files.length === 0) throw new ToolError('"files" is required.');
        return {
          summary: `Upload ${files.length} file${files.length === 1 ? "" : "s"}`,
          preview: files.join("\n"),
          autoSafe: false,
          async run() {
            return show(await browser.upload(target, files));
          },
        };
      },
    ),
    tool(
      "browser_wait",
      "Wait for something on the open page: text to appear (text), text to disappear (gone), a selector to exist, or a number of milliseconds. Returns the page afterwards.",
      object(
        {
          text: { type: "string" },
          gone: { type: "string" },
          selector: { type: "string" },
          ms: { type: "integer" },
          timeout_ms: { type: "integer", description: "Give up after this long. Default 10000." },
        },
        [],
      ),
      (args) => ({
        summary: "Wait for the page",
        autoSafe: true,
        async run() {
          return show(
            await browser.waitFor({
              text: typeof args.text === "string" ? args.text : undefined,
              gone: typeof args.gone === "string" ? args.gone : undefined,
              selector: typeof args.selector === "string" ? args.selector : undefined,
              ms: typeof args.ms === "number" ? args.ms : undefined,
              timeoutMs: typeof args.timeout_ms === "number" ? args.timeout_ms : undefined,
            }),
          );
        },
      }),
    ),
    tool(
      "browser_history",
      "Go back, go forward or reload the open page.",
      object({ direction: { type: "string", enum: ["back", "forward", "reload"] } }, ["direction"]),
      (args) => ({
        summary: `Go ${String(args.direction)}`,
        autoSafe: true,
        async run() {
          return show(await browser.history(String(args.direction) as "back" | "forward" | "reload"));
        },
      }),
    ),
    tool(
      "browser_tabs",
      "List, open, switch to or close browser tabs. Tabs are numbered from 1.",
      object(
        {
          action: { type: "string", enum: ["list", "new", "switch", "close"] },
          index: { type: "integer" },
          url: { type: "string" },
        },
        ["action"],
      ),
      (args) => {
        const action = String(args.action) as "list" | "new" | "switch" | "close";
        const address = typeof args.url === "string" && args.url.trim() ? url(args.url) : undefined;
        return {
          summary: `Tabs: ${action}`,
          preview: address ?? "",
          autoSafe: !address || looksPublic(address),
          async run() {
            return show(
              await browser.tabs(action, {
                index: typeof args.index === "number" ? args.index : undefined,
                url: address,
              }),
            );
          },
        };
      },
    ),
    tool(
      "browser_eval",
      "Run JavaScript in the open page and return the result, for reading data the outline does not show. Use it sparingly: it can do anything the page can.",
      object({ script: { type: "string", description: "An expression, or statements with a return." } }, ["script"]),
      (args) => {
        const script = String(args.script ?? "").trim();
        if (!script) throw new ToolError('"script" is required.');
        return {
          summary: "Run script in the page",
          preview: script.slice(0, 1500),
          autoSafe: false,
          async run() {
            return browser.run(script);
          },
        };
      },
    ),
    tool(
      "browser_screenshot",
      "Take a screenshot of the open page (or one mark, or the whole scrolling page) and look at it. Use it only for things the outline cannot show, such as a chart or an image.",
      object(
        {
          mark: { type: "integer" },
          full: { type: "boolean" },
          question: { type: "string", description: "What to look for." },
        },
        [],
      ),
      (args, ctx) => ({
        summary: "Screenshot the open page",
        autoSafe: true,
        async run(): Promise<string | ToolOutput> {
          return capture(ctx, args);
        },
      }),
    ),
    tool(
      "browser_logs",
      "Read what the page logged: console messages, script errors and failed requests. Useful when a page does not behave.",
      object({}, []),
      () => ({
        summary: "Read the page log",
        autoSafe: true,
        async run() {
          return browser.logs();
        },
      }),
    ),
    tool("browser_close", "Close the browser when you are done with it.", object({}, []), () => ({
      summary: "Close the browser",
      autoSafe: true,
      async run() {
        await browser.close();
        return "Closed.";
      },
    })),
  ];
}
