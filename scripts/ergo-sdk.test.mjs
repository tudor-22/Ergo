import { test } from "node:test";
import assert from "node:assert/strict";
import { pair } from "./ergo-pair.mjs";
import { Ergo } from "./ergo-sdk.mjs";
test("pairing covers one chat, rejects invalid tokens, prevents replay and revokes", async () => {
  const server = await pair({ export: async (chat) => ({ chat }) }, "only");
  const base = "http://127.0.0.1:" + server.port;
  const send = (path, token, method = "GET") =>
    fetch(base + path, {
      method,
      headers: { Authorization: "Bearer " + token },
    });
  try {
    assert.equal((await send("/v1/chat", "")).status, 403);
    const { token } = await (
      await send("/v1/pair", server.code, "POST")
    ).json();
    assert.equal((await send("/v1/pair", server.code, "POST")).status, 403);
    assert.equal((await send("/v1/chat", "invalid")).status, 403);
    assert.deepEqual(await (await send("/v1/chat", token)).json(), {
      chat: "only",
    });
    assert.equal((await send("/v1/chat", token, "POST")).status, 403);
    assert.equal((await send("/api/workspace", token)).status, 403);
  } finally {
    server.revoke();
  }
  await assert.rejects(send("/v1/chat", ""));
});
test("client streams split events and declines unattended approvals", async () => {
  const client = new Ergo();
  let answer;
  client.request = async (path, body) => {
    if (path.startsWith("thread/tools")) {
      answer = body.decision;
      return;
    }
    return new Response(
      new ReadableStream({
        start(controller) {
          for (const part of [
            'event: tool.update\ndata: {"tool":{"id":"a","status":"awaiting-approval"}}\n\nevent: message.',
            'delta\ndata: {"text":"hi"}\n\n',
          ])
            controller.enqueue(new TextEncoder().encode(part));
          controller.close();
        },
      }),
    );
  };
  const values = await Array.fromAsync(client.stream("sample", "test"));
  assert.equal(answer, "reject");
  assert.equal(values[1].data.text, "hi");
});
