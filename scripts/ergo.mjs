#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { Ergo } from "./ergo-sdk.mjs";
import { pair } from "./ergo-pair.mjs";
const client = new Ergo();
const [command, id, ...args] = process.argv.slice(2);
const print = (value) => console.log(JSON.stringify(value, null, 2));
try {
  switch (command) {
    case "list":
      print((await client.list(id)).chats);
      break;
    case "new":
      console.log(await client.create(id));
      break;
    case "export":
      print(await client.export(id));
      break;
    case "import":
      print(await client.import(JSON.parse(await readFile(id, "utf8"))));
      break;
    case "pair": {
      await client.history(id);
      const { code, expires, port, revoke } = await pair(client, id);
      print({ port, expires, code });
      process.once("SIGINT", revoke);
      process.once("SIGTERM", revoke);
      break;
    }
    case "run": {
      const content = args.join(" ");
      if (!id || !content) throw Error("Provide a chat ID and prompt");
      const controller = new AbortController();
      process.once("SIGINT", () => controller.abort());
      let done = false;
      for await (const { event, data } of client.stream(id, content, {
        signal: controller.signal,
        tools: process.env.ERGO_TOOLS === "1",
      })) {
        if (event === "message.delta") process.stdout.write(data.text);
        if (event === "message.completed")
          done = data.message?.metadata?.status === "complete";
        if (event === "error") throw Error(data.message || "Reply failed");
      }
      console.log();
      if (!done) throw Error("Reply incomplete");
      break;
    }
    default:
      console.log(
        "ergo list [search] | new [project] | run <chat> <prompt> | export <chat> | import <file> | pair <chat>",
      );
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
