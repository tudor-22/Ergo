import { find } from "linkifyjs";
import type { Parent, Root, RootContent } from "mdast";
import type { MouseEvent } from "react";

function isBare(value: string) {
  return /^(?:localhost:\d+|[^:/?#@\s]+\.[^:/?#@\s]+(?:[/?#]|:\d+|$))/i.test(value);
}

function address(value: string) {
  return (/^localhost:\d+/i.test(value) ? "http://" : "https://") + value;
}

// Only transform Markdown prose. Existing links, app mentions, math, images
// and literal code must not be reparsed as new link labels.
export function remarkWebLinks() {
  function walk(parent: Parent) {
    const children: RootContent[] = [];
    for (const node of parent.children) {
      if (node.type === "link") {
        // Models sometimes write [Apple](apple.com), a relative URL in Markdown.
        if (
          isBare(node.url) &&
          find(node.url, "url").some((m) => m.value === node.url)
        ) {
          node.url = address(node.url);
        } else if (node.url.startsWith("//")) {
          node.url = "https:" + node.url;
        }
      } else if (node.type !== "linkReference" && "children" in node) {
        walk(node);
      } else if (node.type === "text" && /[.:]/.test(node.value)) {
        const text = node.value;
        let start = 0;
        for (const match of find(text, "url")) {
          const { value, start: at, end } = match;
          // Ignore local paths, mentions and common file extensions that are also TLDs.
          if (
            /[\\/@]/.test(text[at - 1] ?? "") ||
            !isBare(value) ||
            /\.(md|py|rs|sh|zip|mov)$/i.test(value)
          )
            continue;
          if (at > start)
            children.push({ type: "text", value: text.slice(start, at) });
          children.push({
            type: "link",
            url: address(value),
            children: [{ type: "text", value }],
          });
          start = end;
        }
        if (start) {
          if (start < text.length)
            children.push({ type: "text", value: text.slice(start) });
          continue;
        }
      }
      children.push(node);
    }
    parent.children = children;
  }
  return (tree: Root) => walk(tree);
}

// Delegate at the workspace so citations, summary links and Markdown all
// hand off to the same browser. Leave downloads and attachment URLs alone.
export function followWebLink(event: MouseEvent, open: (url: string) => void) {
  if (
    event.defaultPrevented ||
    event.button > 1 ||
    !(event.target instanceof Element)
  )
    return;
  const anchor = event.target.closest<HTMLAnchorElement>(
    "a[href]:not([download])",
  );
  const href = anchor?.getAttribute("href")?.trim();
  if (!href || !/^https?:\/\//i.test(href)) return;
  event.preventDefault();
  open(href);
}
