/** Version 1 of Ergo's local, single-user JavaScript client. */
export const version = 1;
export class Ergo {
  constructor(origin = process.env.ERGO_URL || "http://127.0.0.1:3000") {
    const url = new URL(origin);
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      !["http:", "https:"].includes(url.protocol)
    )
      throw Error("Use a local Ergo URL");
    this.origin = url.origin;
  }
  async request(path, body, signal) {
    const response = await fetch(this.origin + "/api/" + path, {
      signal,
      redirect: "error",
      headers: {
        origin: this.origin,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
    if (!response.ok)
      throw Error("Ergo returned " + response.status + " for " + path);
    return response;
  }
  async list(search = "") {
    return (
      await this.request("workspace?q=" + encodeURIComponent(search))
    ).json();
  }
  async change(data) {
    return (await this.request("workspace", data)).json();
  }
  async create(project) {
    return (await this.change({ action: "create", project })).id;
  }
  async history(chat) {
    return (
      await this.request("thread?chat=" + encodeURIComponent(chat))
    ).json();
  }
  async export(chat) {
    const { conversation, messages } = await this.history(chat);
    return {
      version,
      title: conversation.title,
      messages: messages.map(({ role, content }) => ({ role, content })),
    };
  }
  async import(data, project) {
    if (data.version !== version) throw Error("Unsupported export version");
    return this.change({ action: "import", data, project });
  }
  async *stream(chat, content, { tools = false, signal, approve } = {}) {
    const response = await this.request(
      "thread/messages?chat=" + encodeURIComponent(chat),
      { content, agentTools: tools },
      signal,
    );
    let pending = "";
    const answered = new Set();
    for await (const piece of response.body.pipeThrough(
      new TextDecoderStream(),
    )) {
      pending += piece;
      const parts = pending.split(/\r?\n\r?\n/);
      pending = parts.pop();
      for (const block of parts) {
        const event = block.match(/^event:\s*(.*)$/m)?.[1]?.trim();
        const value = block.match(/^data:\s*(.*)$/m)?.[1];
        if (!event || !value) continue;
        const data = JSON.parse(value);
        const tool = data.tool;
        if (
          event === "tool.update" &&
          tool?.status === "awaiting-approval" &&
          !answered.has(tool.id)
        ) {
          answered.add(tool.id);
          const decision = approve && (await approve(tool)) ? "once" : "reject";
          await this.request(
            "thread/tools/" + encodeURIComponent(tool.id) + "/decision",
            { decision },
            signal,
          );
        }
        yield { event, data };
      }
    }
  }
}
