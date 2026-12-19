import { serviceFetch, passthrough, badGateway } from "@/lib/service-client";
import { LOCAL_USER } from "@/lib/local-user";

async function handle(request: Request) {
  try {
    return passthrough(await serviceFetch("/workspace" + new URL(request.url).search, {
      method: request.method, user: LOCAL_USER, signal: request.signal,
      ...(request.method === "POST" ? { body: await request.text(), headers: { "content-type": "application/json" } } : {}),
    }));
  } catch { return badGateway(); }
}
export { handle as GET, handle as POST };
