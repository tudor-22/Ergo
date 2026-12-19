import { ToolError } from "../workspace";

export const purchaseControl =
  /\b(?:place (?:my |your |the )?order|submit (?:my |your |the )?order|confirm (?:and pay|order|purchase|payment)|complete (?:my |your |the )?(?:purchase|order|payment)|buy (?:now|with one click)|pay (?:now|and place order)|order with obligation to pay|one.click purchase)\b|^(?:purchase|pay|order now)$|^pay\s*[$€£¥\d]/i;
export const privateField =
  /password|passcode|one.time.code|verification code|card number|credit card|debit card|security code|\b(?:cvv|cvc|otp)\b|cc-(?:number|exp|csc)/i;
export type Order = {
  mark: number;
  product: string;
  total: string;
  terms: string;
};

export function reviewOrder(
  order: Order,
  url: string,
  text: string,
  label: string,
) {
  const page = new URL(url);
  if (
    page.protocol !== "https:" &&
    !(
      page.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(page.hostname)
    )
  )
    throw new ToolError("Use a secure checkout page.");
  if (!purchaseControl.test(label.trim()))
    throw new ToolError("Choose the final order button on the review page.");
  const plain = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const product = plain(order.product);
  const amount = plain(order.total);
  const body = plain(text);
  if (product.length < 2 || !body.includes(product))
    throw new ToolError("Copy the exact product name from the order review.");
  if (
    !/^(?:(?:\p{Sc}|[a-z]{3}) ?\d(?:[\d., ]*\d)?|\d(?:[\d., ]*\d)? ?(?:\p{Sc}|[a-z]{3}))$/u.test(
      amount,
    )
  )
    throw new ToolError("Include the total and currency exactly as shown.");
  const escaped = amount.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exact = new RegExp(
    "^[\\s:–—-]*" + escaped + "(?![a-z0-9]|[., ]\\d)",
    "i",
  );
  const totals = [
    ...body.matchAll(
      /\b(?:grand total|order total|total(?: due| to pay)?|amount due)\b/g,
    ),
  ];
  const last = totals.at(-1);
  const buttonPrice = new RegExp("(?:^|\\s)" + escaped + "(?:$|\\s)", "i");
  if (
    !last ||
    (/\d/.test(label) && !buttonPrice.test(plain(label))) ||
    !exact.test(body.slice(last.index + last[0].length))
  )
    throw new ToolError(
      "The final total could not be verified. Check the page and ask the person to finish manually if unclear.",
    );
  return {
    merchant: page.origin,
    preview: [
      page.origin,
      order.product,
      order.terms,
      "Total · " + order.total,
      "Button · " + label,
    ].join("\n"),
  };
}
