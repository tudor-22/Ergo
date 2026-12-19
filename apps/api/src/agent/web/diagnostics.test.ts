import { it, expect } from "vitest";
import { createServer } from "node:http";
import { createWebEngine } from "./engine";
import { findBrowser } from "../browser";
import { NetworkLog } from "./diagnostics";

it("keeps requests bounded, drops login data, separates tabs and captures redirects", () => {
  const log = new NetworkLog();
  const push = (id: number, sessionId = "a") =>
    log.event({
      sessionId,
      method: "Network.requestWillBeSent",
      params: {
        timestamp: id,
        requestId: String(id),
        request: {
          url: "https://user:pass@example.com/test?secret=123#private",
          method: "GET",
          headers: {
            Authorization: "secret",
            Cookie: "secret",
            Accept: "text/plain",
          },
        },
        redirectResponse: { status: 302 },
      },
    });
  for (let i = 1; i <= 160; i++) push(i);
  push(160);
  push(161, "b");
  expect(log.list("a")).toHaveLength(149);
  expect(log.list("a").at(-2)).toMatchObject({ redirected: true, status: 302 });
  expect(log.list("b")).toHaveLength(1);
  expect(log.list("b")[0]).toMatchObject({
    url: "https://example.com/test",
    requestHeaders: { Accept: "text/plain" },
  });
  log.clear();
  expect(log.list("a")).toEqual([]);
});

it.skipIf(!findBrowser())(
  "resizes Chromium, interacts, inspects responses, traces and audits a local site",
  async () => {
    const server = createServer((req, res) => {
      if (req.url?.startsWith("/data")) {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "Set-Cookie": "secret=test",
        });
        res.end(JSON.stringify({ ok: true, token: "demo-secret" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(
        '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width"><title>Preview QA</title><h1>Browser QA</h1><button style="position:fixed;right:0;bottom:0;width:100px;height:60px" onclick="document.title=\'Clicked\';fetch(\'/data?key=secret\')">Click me</button></html>',
      );
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    const browser = createWebEngine({ executable: findBrowser()! });
    try {
      if (!address || typeof address === "string") throw Error();
      await browser.open("http://127.0.0.1:" + address.port);
      await browser.trace("start");
      for (const [width, height] of [
        [997, 858],
        [390, 617],
      ]) {
        await browser.viewport(width, height);
        expect(await browser.inspect()).toMatchObject({ width, height });
        await browser.point(width - 15, height - 20);
      }
      const trace = await browser.trace("stop");
      expect(trace).toMatchObject({
        status: "idle",
        events: expect.any(Number),
      });
      expect("events" in trace && trace.events).toBeGreaterThan(0);
      expect(await browser.trace("export")).toMatchObject({
        traceEvents: expect.any(Array),
      });
      const rows = browser.network().filter((row) => row.url.endsWith("/data"));
      expect(rows).toHaveLength(2);
      expect(JSON.stringify(rows)).not.toContain("secret");
      expect(await browser.response(rows[1].id)).toMatchObject({
        text: '{"ok":true,"token":[hidden]}',
      });
      const result = await browser.lighthouse();
      expect(result.scores).toMatchObject({
        performance: expect.any(Number),
        accessibility: expect.any(Number),
        seo: expect.any(Number),
        "best-practices": expect.any(Number),
      });
      expect((await browser.inspect()).title).toBe("Clicked");
    } finally {
      await browser.close();
      server.close();
    }
  },
  120000,
);
