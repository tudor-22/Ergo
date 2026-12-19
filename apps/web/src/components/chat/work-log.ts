import type { ToolRecord } from "@ergo/shared";
import { latestPlan } from "./plan-card";
import { streamingParts, type StreamingPart } from "./streaming-prose";

type Event = { kind: "event"; tools: ToolRecord[] };

// A tool starts between assistant turns. Later status events retain its original offset.
export function withWorkEvents(
  text: string,
  tools: ToolRecord[],
): (StreamingPart | Event)[] {
  const parts: (StreamingPart | Event)[] = [];
  let start = 0;
  let lastStep = "";
  for (const tool of tools) {
    // Some models send only tool calls before the answer. Use their actual
    // active step until they start writing, without inventing narration.
    if (tool.name === "plan_update") {
      if (tool.textOffset === 0 && !start && tool.status === "done") {
        const step = latestPlan([tool]).find(
          (item) => item.status === "in_progress",
        );
        if (step && step.content !== lastStep) {
          parts.push({ kind: "prose", text: step.content });
          lastStep = step.content;
        }
      }
      continue;
    }
    const end = Math.min(text.length, Math.max(start, tool.textOffset ?? 0));
    if (end > start) parts.push(...streamingParts(text.slice(start, end)));
    if (tool.status !== "awaiting-approval") {
      const previous = parts.at(-1);
      if (
        previous?.kind === "event" &&
        tool.status === "done" &&
        previous.tools.at(-1)?.status === "done"
      )
        previous.tools.push(tool);
      else parts.push({ kind: "event", tools: [tool] });
    }
    start = end;
  }
  if (start < text.length) parts.push(...streamingParts(text.slice(start)));
  return parts;
}

// Keep the complete reply visible when older clients omitted offsets or the
// final text was normalized. Never tuck away a web artifact or code block.
export function completedWork(text: string, tools: ToolRecord[]) {
  const cut = tools.at(-1)?.textOffset ?? 0;
  if (
    !cut ||
    !text.startsWith("\n\n", cut) ||
    !text.slice(cut).trim() ||
    text.slice(0, cut).includes("```")
  )
    return { answer: text, updates: "" };
  return { answer: text.slice(cut).trimStart(), updates: text.slice(0, cut) };
}
