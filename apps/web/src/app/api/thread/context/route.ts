import { badGateway, passthrough, serviceFetch } from "@/lib/service-client";
import { LOCAL_USER } from "@/lib/local-user";

export async function GET(request: Request) {
  try {
    return passthrough(await serviceFetch("/thread/context" + new URL(request.url).search, { method: "GET", user: LOCAL_USER }));
  } catch {
    return badGateway();
  }
}
