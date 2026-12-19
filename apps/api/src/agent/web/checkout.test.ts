import { createServer } from "node:http";
import { expect, it } from "vitest";
import { findBrowser } from "../browser";
import { createWebEngine } from "./engine";
import { reviewOrder } from "./checkout";
import { shoppingRequest } from "../shopping";
import { buildOutline } from "./outline";

const order = {
  mark: 1,
  product: "Sample Phone",
  total: "$42.00",
  terms: "1 blue, standard shipping",
};
it("requires the current product and final charge on a secure review page", () => {
  const verify = (body: string) =>
    reviewOrder(order, "https://shop.test/review", body, "Place order");
  expect(verify("Sample Phone Grand Total $42.00").merchant).toBe(
    "https://shop.test",
  );
  expect(() => verify("Different Phone Total $42.00")).toThrow(/product/);
  expect(() => verify("Sample Phone Subtotal $42.00 Total $49.00")).toThrow(
    /total/,
  );
  expect(() => verify("Sample Phone Total $42.001")).toThrow(/total/);
  expect(() =>
    reviewOrder(
      order,
      "https://shop.test",
      "Sample Phone Total $42.00",
      "Pay $49.00",
    ),
  ).toThrow(/total/);
  expect(() => verify("Sample Phone Total $90.00 Discount $42.00")).toThrow(
    /total/,
  );
  expect(verify("Sample Phone Order total:\n$42.00 Place order").merchant).toBe(
    "https://shop.test",
  );
  expect(() =>
    reviewOrder(
      order,
      "http://shop.test",
      "Sample Phone Total $42.00",
      "Pay now",
    ),
  ).toThrow(/secure/);
  expect(() =>
    reviewOrder(
      order,
      "https://shop.test",
      "Sample Phone Total $42.00",
      "Continue",
    ),
  ).toThrow(/final/);
});
it("recognizes store requests and keeps code tasks out of shopping mode", () => {
  for (const s of [
    "buy me an iPhone Duo",
    "order me one of those",
    "please place my order",
    "add it to the bag",
  ])
    expect(shoppingRequest(s)).toBe(true);
  for (const s of [
    "sort in alphabetical order",
    "implement a buy button",
    "debug this checkout",
    "look at the current tab",
  ])
    expect(shoppingRequest(s)).toBe(false);
});
it("hides sensitive field values in page outlines", () => {
  const result = buildOutline([
    {
      nodeId: "a",
      backendDOMNodeId: 1,
      role: { value: "textbox" },
      name: { value: "Card number" },
      value: { value: "private value" },
    },
  ]);
  expect(result.text).not.toContain("private value");
});
it.skipIf(!findBrowser())(
  "protects final actions and binds a single click to unchanged review details",
  async () => {
    const server = createServer((_, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(`<title>Demo checkout</title><h1>Sample Phone</h1><p>Order total $42.00</p><p id="shipping">Standard</p>
    <button onclick="document.title='Demo confirmed';this.disabled=true">Place order</button>
    <input aria-label="Card number" autocomplete="cc-number"></input>`);
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const browser = createWebEngine({ executable: findBrowser()! });
    try {
      const addr = server.address();
      if (!addr || typeof addr === "string") throw Error();
      const report = await browser.open("http://127.0.0.1:" + addr.port);
      expect(report.page).toContain('[1] button "Place order"');
      await expect(browser.click({ mark: 1 })).rejects.toThrow(
        /browser_place_order/,
      );
      await expect(browser.click({ selector: "button" })).rejects.toThrow(
        /browser_place_order/,
      );
      await expect(browser.type({ mark: 1 }, "test")).rejects.toThrow(
        /browser_place_order/,
      );
      await expect(browser.press("Enter")).rejects.toThrow(
        /browser_place_order/,
      );
      await expect(browser.type({ mark: 2 }, "sample")).rejects.toThrow(
        /handoff/,
      );
      const first = await browser.prepareOrder(order);
      await browser.run(
        "document.querySelector('p').innerText='Order total $49.00'",
      );
      await expect(first.submit()).rejects.toThrow(/total/);
      await browser.run(
        "document.querySelector('p').innerText='Order total $42.00'",
      );
      const old = await browser.prepareOrder(order);
      await browser.run(
        "document.getElementById('shipping').innerText='Express'",
      );
      await expect(old.submit()).rejects.toThrow(/changed/);
      expect((await browser.inspect()).title).toBe("Demo checkout");
      const next = await browser.prepareOrder({
        ...order,
        terms: "1 blue, express",
      });
      expect((await next.submit()).page).toContain("Demo confirmed");
      await expect(next.submit()).rejects.toThrow(/already/);
    } finally {
      await browser.close();
      server.close();
    }
  },
  20000,
);
