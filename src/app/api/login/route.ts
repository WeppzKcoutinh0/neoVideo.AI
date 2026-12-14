import { NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  SESSION_DAYS,
  checkCredentials,
  createSession,
} from "@/lib/auth";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    username?: string;
    password?: string;
  };

  if (!process.env.APP_USERNAME || !process.env.APP_PASSWORD) {
    return NextResponse.json(
      {
        error:
          "Login ainda não configurado. Defina APP_USERNAME e APP_PASSWORD nas variáveis de ambiente da Vercel.",
      },
      { status: 500 },
    );
  }

  if (!checkCredentials(body.username ?? "", body.password ?? "")) {
    await new Promise((r) => setTimeout(r, 700)); // freia tentativas de adivinhar a senha
    return NextResponse.json({ error: "Usuário ou senha incorretos" }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSession(process.env.APP_USERNAME), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
