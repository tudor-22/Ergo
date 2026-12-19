import { toolsFromMetadata, type Message } from "@ergo/shared";
import { splitFencedBlocks } from "./code-split";
import { completedWork } from "./work-log";

export const REPLY_SOUND = "/media/sounds/ergo-reply.mp3";

type Desktop = { notifyReply?: (body: string) => void };
export function desktopNotifier() {
  if (typeof window === "undefined") return;
  return (window as Window & { ergoDesktop?: Desktop }).ergoDesktop
    ?.notifyReply;
}

// Only include the visible answer. Progress, tool output and reasoning belong in chat.
export function replyPreview(message: Pick<Message, "content" | "metadata">) {
  const tools = toolsFromMetadata(message.metadata ?? {}).filter(
    (tool) => tool.name !== "plan_update",
  );
  const { answer } = completedWork(message.content, tools);
  const parts = splitFencedBlocks(answer);
  const text = parts
    .flatMap((part) => (part.kind === "prose" ? [part.text] : []))
    .join(" ")
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/^\s*(?:#{1,6}|>|[-*+])\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) {
    if (parts.some((part) => part.kind === "code")) return "Sent a code block";
    if (parts.some((part) => part.kind === "app" || part.kind === "ui"))
      return "Sent an interactive preview";
    return "Sent an attachment";
  }
  const chars = Array.from(text);
  return chars.length > 180
    ? chars.slice(0, 179).join("").trimEnd() + "…"
    : text;
}

export function notifyReply(message: Message, enabled?: boolean) {
  if (enabled === false || (!document.hidden && document.hasFocus())) return;
  try {
    const desktop = desktopNotifier();
    if (desktop) {
      desktop(replyPreview(message));
    } else if (
      enabled &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      const notification = new Notification("Ergo", {
        body: replyPreview(message),
        silent: true,
        icon: "/icon.png",
        tag: "ergo-reply-" + message.conversationId,
      });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    }
  } catch (error) {
    // Unsupported platforms and revoked permissions must never break chat.
    console.debug("Reply notification unavailable", error);
  }
}
