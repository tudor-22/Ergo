import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { BrowserPanel } from "./browser-panel";
import { FormattedText } from "./formatted-text";
import { followWebLink } from "./web-links";
import { request } from "./workspace-client";

vi.mock("./workspace-client", () => ({ request: vi.fn() }));
afterEach(() => vi.clearAllMocks());

it("anchors bare domains in prose without trailing punctuation or nested links", () => {
  render(
    <FormattedText
      text={
        "Done. I'm now on apple.com. See **developer.apple.com** (apple.com/shop?a=1&b=2#mac), [Apple](apple.com), [apple.com](https://support.apple.com/) and http://example.org."
      }
    />,
  );
  expect(
    screen
      .getAllByRole("link")
      .map((a) => [a.textContent, a.getAttribute("href")]),
  ).toEqual([
    ["apple.com", "https://apple.com"],
    ["developer.apple.com", "https://developer.apple.com"],
    ["apple.com/shop?a=1&b=2#mac", "https://apple.com/shop?a=1&b=2#mac"],
    ["Apple", "https://apple.com"],
    ["apple.com", "https://support.apple.com/"],
    ["http://example.org", "http://example.org"],
  ]);
});

it("leaves literal code, file paths, filenames and email addresses alone", () => {
  render(
    <FormattedText
      text={
        "Use `apple.com` in README.md or main.py, /tmp/apple.com and help@apple.com.\n\n```txt\napple.com\n```"
      }
    />,
  );
  expect(
    screen.getAllByRole("link").map((a) => a.getAttribute("href")),
  ).toEqual(["mailto:help@apple.com"]);
});

it("keeps downloads, files and non-web actions out of the browser", () => {
  const open = vi.fn();
  const { container } = render(
    <div
      onClick={(e) => {
        followWebLink(e, open);
        e.preventDefault();
      }}
    >
      <a href="/api/attachments/1" target="_blank" rel="noopener noreferrer">Attachment</a>
      <a href="https://example.org/report" download>
        Download
      </a>
      <a href="mailto:user@example.com">Email</a>
      <a href="#app-local">App</a>
    </div>,
  );
  container.querySelectorAll("a").forEach((a) => fireEvent.click(a));
  expect(open).not.toHaveBeenCalled();
});

it("opens the chat browser once per click, reuses it and never replays a consumed link", async () => {
  vi.mocked(request).mockResolvedValue({ closed: true });
  function Harness() {
    const [url, setUrl] = useState<string | null>(null);
    const [shown, show] = useState(false);
    return (
      <div
        onClick={(e) =>
          followWebLink(e, (href) => {
            setUrl(href);
            show(true);
          })
        }
      >
        <FormattedText text="apple.com and [**second**](https://example.org/page)" />
        <button onClick={() => show(true)}>Show browser</button>
        {shown && (
          <BrowserPanel
            id="current-chat"
            destination={url}
            onConsumed={setUrl}
            close={() => show(false)}
            ask={() => {}}
          />
        )}
      </div>
    );
  }
  render(<Harness />);
  const opens = () =>
    vi.mocked(request).mock.calls.filter(([input]) => input?.op === "open");
  for (const [n, label] of ["apple.com", "second", "second"].entries()) {
    expect(fireEvent.click(screen.getByText(label))).toBe(false);
    await waitFor(() => expect(opens()).toHaveLength(n + 1));
    expect(opens()[n]).toEqual([
      {
        action: "browser",
        op: "open",
        url: n ? "https://example.org/page" : "https://apple.com",
      },
      "?chat=current-chat",
    ]);
  }
  fireEvent.click(screen.getByLabelText("Close panel"));
  fireEvent.click(screen.getByText("Show browser"));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      { action: "browser", op: "frame" },
      "?chat=current-chat",
    ),
  );
  expect(opens()).toHaveLength(3);
});
