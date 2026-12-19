import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";

/** One read-only chat through a separately forwarded loopback port. Never forward the main application. */
export async function pair(
  client,
  chat,
  { lifetime = 3600000, port = 0 } = {},
) {
  const code = randomBytes(24).toString("base64url");
  let active = true,
    used = false,
    token = "";
  const expires = Date.now() + lifetime;
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    const deny = () => {
      res.statusCode = 403;
      res.end("{}");
    };
    if (!active || Date.now() >= expires || req.headers.origin) return deny();
    if (
      req.method === "POST" &&
      req.url === "/v1/pair" &&
      !used &&
      req.headers.authorization === "Bearer " + code
    ) {
      used = true;
      token = randomBytes(32).toString("base64url");
      return res.end(JSON.stringify({ token, expires }));
    }
    if (
      !used ||
      req.method !== "GET" ||
      req.url !== "/v1/chat" ||
      req.headers.authorization !== "Bearer " + token
    )
      return deny();
    try {
      const result = await client.export(chat);
      if (!active || Date.now() >= expires) return deny();
      res.end(JSON.stringify(result));
    } catch {
      res.statusCode = 404;
      res.end("{}");
    }
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  const revoke = () => {
    active = false;
    token = "";
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  };
  const timer = setTimeout(revoke, lifetime);
  return { code, port: server.address().port, expires, revoke };
}
