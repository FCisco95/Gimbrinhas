import { NextResponse, type NextRequest } from "next/server";

/** Só na demonstração: dá a cada visitante um id próprio, para ninguém ver os dados de outro. */
export function proxy(request: NextRequest) {
  if (process.env.COMANDA_DEMO !== "1" || request.cookies.has("comanda_demo")) return NextResponse.next();
  const id = crypto.randomUUID();
  request.cookies.set("comanda_demo", id);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set("comanda_demo", id, { httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:", maxAge: 86_400, path: "/" });
  return response;
}
export const config = { matcher: ["/((?!_next/|favicon|icon|.*\\.(?:png|jpg|svg|webmanifest)$).*)"] };
