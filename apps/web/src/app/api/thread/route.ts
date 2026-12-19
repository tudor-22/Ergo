import { badGateway, passthrough, serviceFetch, unauthorized } from "@/lib/service-client";
import { LOCAL_USER } from "@/lib/local-user";

export async function GET(request: Request) {

  try {
    const upstream = await serviceFetch("/thread" + new URL(request.url).search, { method: "GET", user: LOCAL_USER });
    return passthrough(upstream);
  } catch {
    return badGateway();
  }
}

export async function DELETE(request: Request) {

  try {
    const upstream = await serviceFetch("/thread" + new URL(request.url).search, { method: "DELETE", user: LOCAL_USER });
    return passthrough(upstream);
  } catch {
    return badGateway();
  }
}
