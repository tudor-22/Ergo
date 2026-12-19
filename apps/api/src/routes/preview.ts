import { browserAddress } from "../agent/web/address";
import { z } from "zod";
import { needsBrowserDownload, type BrowserController } from "../agent/browser";
import { ToolError } from "../agent/workspace";
import { dirname, join } from "node:path";
import type { ServerDeps } from "../deps";
import { modelScope } from "../model/scope";

const coordinate = z.number().min(0).max(8192);
const action = z.discriminatedUnion("op", [
  z.object({op:z.enum(["network","lighthouse"])}),
  z.object({op:z.literal("response"),requestId:z.number().int().positive()}),
  z.object({op:z.literal("trace"),mode:z.enum(["start","stop","status","export"])}),
  z.object({ op: z.literal("open"), url: z.string().min(1).max(2048) }),
  z.object({
    op: z.literal("resize"),
    width: z.number().int().min(100).max(4096),
    height: z.number().int().min(80).max(3072),
  }),
  z.object({
    op: z.literal("point"),
    x: coordinate,
    y: coordinate,
    delta: z.number().min(-2400).max(2400).optional(),
    to: z.object({ x: coordinate, y: coordinate }).optional(),
  }),
  z.object({
    op: z.literal("key"),
    key: z
      .string()
      .min(1)
      .max(16)
      .regex(
        /^(?:.|Enter|Escape|Tab|Backspace|Delete|Arrow(?:Left|Right|Up|Down)|Home|End)$/u,
      ),
  }),
  z.object({ op: z.enum(["back", "forward", "reload", "frame", "close"]) }),
]);

async function frame(browser: BrowserController) {
  const [info, jpeg] = await Promise.all([
    browser.inspect(),
    browser.screenshot(),
  ]);
  return { ...info, jpeg, logs: browser.logs(20) };
}

// The chat parameter is authenticated and checked for ownership by scopeModels.
// The panel mirrors a real browser session without injecting the page into Ergo.
export async function previewAction(deps: ServerDeps, body: unknown) {
  const scope = modelScope.getStore();
  if (!scope)
    throw Object.assign(new Error("Select a chat first."), { statusCode: 400 });
  const parsed = action.safeParse(body);
  if (!parsed.success)
    throw Object.assign(new Error("Invalid preview action."), {
      statusCode: 400,
    });
  const input = parsed.data;
  const browser = deps.agent.session(scope.id).browser;
  try {
    if (input.op === "close") {
      await browser.close();
      return { closed: true };
    }
    if (input.op === "open") {
      const url = browserAddress(input.url);
      if (
        await needsBrowserDownload(join(dirname(deps.agent.iconDir), "browser"))
      )
        throw new ToolError(
          "Set up a browser in Computer access before opening a preview.",
        );
      await browser.open(url);
    } else {
      if (!browser.active()) return { closed: true };
      switch (input.op) {
        case "network": return {rows:browser.network()};
        case "response": return await browser.response(input.requestId);
        case "trace": return await browser.trace(input.mode);
        case "lighthouse": return await browser.lighthouse();
        case "resize":
          await browser.viewport(input.width, input.height);
          break;
        case "key":
          await browser.input(input.key);
          break;
        case "point":
          await browser.point(input.x, input.y, input.delta, input.to);
          break;
        case "back":
        case "forward":
        case "reload":
          await browser.history(input.op);
          break;
      }
    }
    return await frame(browser);
  } catch (error) {
    throw Object.assign(
      new Error(
        error instanceof Error ? error.message : "Browser preview unavailable",
      ),
      { statusCode: 400 },
    );
  }
}
