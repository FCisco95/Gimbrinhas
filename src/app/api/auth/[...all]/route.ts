import { toNextJsHandler } from "better-auth/next-js";
import { getDb, isDemo } from "@/db/client";
import { getAuth, signupOpen } from "@/server/auth";

const notFound = () => new Response(null, { status: 404 });

export async function GET(request: Request) {
  if (isDemo()) return notFound();
  return toNextJsHandler(await getAuth()).GET(request);
}

export async function POST(request: Request) {
  if (isDemo()) return notFound();
  // Com o registo fechado, responde antes de procurar o email: não se fica a saber se existe.
  if (new URL(request.url).pathname.replace(/\/+$/, "").endsWith("/sign-up/email") && !(await signupOpen(await getDb())))
    return Response.json({ code: "SIGNUP_CLOSED", message: "O registo está fechado." }, { status: 403 });
  return toNextJsHandler(await getAuth()).POST(request);
}
