import { afterEach, expect, it, vi } from "vitest";
import { type Message } from "@ergo/shared";
import { notifyReply, replyPreview } from "./reply-notifications";

const reply: Message = {
  id: "a1",
  conversationId: "c",
  role: "assistant",
  attachments: [],
  createdAt: "2026-12-19",
  content:
    "Checking\n\n**Done** with [your file](file:///private).\n```ui\n{}\n```",
  metadata: {
    reasoning: "Hidden",
    tools: [
      {
        id: "abc",
        name: "edit_file",
        kind: "write",
        status: "done",
        summary: "Edit",
        textOffset: 8,
      },
    ],
  },
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("keeps work logs and panel data out of the preview", () => {
  expect(replyPreview(reply)).toBe("Done with your file.");
  expect(replyPreview({ ...reply, content: "```ui\n{}\n```" })).toBe(
    "Sent an interactive preview",
  );
  expect(
    Array.from(replyPreview({ ...reply, content: "a".repeat(300) })),
  ).toHaveLength(180);
});
it("notifies on desktop only when the chat is in the background and alerts are enabled", () => {
  const desktop = vi.fn();
  vi.stubGlobal("ergoDesktop", { notifyReply: desktop });
  const focused = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  notifyReply(reply, true);
  expect(desktop).not.toHaveBeenCalled();
  focused.mockReturnValue(false);
  notifyReply(reply, false);
  expect(desktop).not.toHaveBeenCalled();
  notifyReply(reply);
  expect(desktop).toHaveBeenCalledExactlyOnceWith("Done with your file.");
});
it("uses a silent browser notification so the MP3 is the only sound", () => {
  const create = vi.fn();
  vi.stubGlobal(
    "Notification",
    class {
      static permission = "granted";
      constructor(title: string, opts: NotificationOptions) {
        create(title, opts);
      }
    },
  );
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  notifyReply(reply);
  expect(create).not.toHaveBeenCalled();
  notifyReply(reply, true);
  expect(create).toHaveBeenCalledWith(
    "Ergo",
    expect.objectContaining({
      body: "Done with your file.",
      silent: true,
      icon: "/icon.png",
    }),
  );
});
