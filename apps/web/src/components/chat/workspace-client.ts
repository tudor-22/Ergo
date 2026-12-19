export type Chat = {
  id: string;
  title: string;
  project: string | null;
  archived: string | null;
  pinned: boolean;
  checkout: string | null;
  updated: string;
};
export type Project = {
  id: string;
  root: string;
  instructions: string;
  name: string;
};
export type Rule = {
  action: string;
  resource: string;
  effect: "ask" | "deny" | "allow";
};
export type TourStep = "model" | "access" | "chat" | "projects" | "browser" | "tasks" | "start";
export type Preferences = {
  onboarding?: TourStep | "done";
  memory?: boolean;
  showThinking?: boolean;
  voice?: string;
  notify?: boolean;
  sound?: boolean;
  interactiveUi?: boolean;
  zoom?: number;
  contrast?: boolean;
  accent?: string;
  reducedMotion?: boolean;
  imageEndpoint?: string;
  instructions?: string;
  rules?: Rule[];
};
export type Catalog = {
  projects: Project[];
  chats: Chat[];
  prefs: Preferences;
  files: {
    id: string;
    filename: string;
    chat: string;
    kind: string;
    mime: string;
  }[];
};
export type Payload = Record<string, unknown>;
export async function request<T>(
  data?: Payload,
  query = "",
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/workspace" + query, {
    signal,
    cache: "no-store",
    ...(data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(result.message || result.error || "Workspace unavailable");
  return result;
}
export function work<T>(id: string, op: string, options: Payload = {}) {
  return request<T>({ action: "work", id, op, ...options });
}
export function download(filename: string, value: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
