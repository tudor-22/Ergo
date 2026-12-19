import { badGateway, passthrough, serviceFetch } from "@/lib/service-client";
import { LOCAL_USER } from "@/lib/local-user";

export async function POST(request: Request) {
  try {
    return passthrough(await serviceFetch("/thread/compact" + new URL(request.url).search, { method: "POST", user: LOCAL_USER }));
  } catch {
    return badGateway();
  }
}
