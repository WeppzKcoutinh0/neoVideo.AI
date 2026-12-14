// Autenticação de usuário único, sem banco de dados.
// Usuário e senha ficam em variáveis de ambiente (APP_USERNAME / APP_PASSWORD).
// O cookie de sessão é assinado com HMAC-SHA256 (Web Crypto: roda no Node e no Edge).

export const SESSION_COOKIE = "neo_session";
export const SESSION_DAYS = 30;

const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(str: string): string {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  return atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
}

function getSecret(): string {
  const s =
    process.env.AUTH_SECRET ||
    `neo::${process.env.APP_USERNAME ?? ""}::${process.env.APP_PASSWORD ?? ""}`;
  return s;
}

async function hmac(data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(getSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return b64url(sig);
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function createSession(username: string): Promise<string> {
  const payload = b64url(
    enc.encode(
      JSON.stringify({ u: username, exp: Date.now() + SESSION_DAYS * 864e5 }),
    ),
  );
  return `${payload}.${await hmac(payload)}`;
}

export async function verifySession(token?: string | null): Promise<boolean> {
  if (!token) return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = await hmac(payload);
  if (!safeEqual(sig, expected)) return false;
  try {
    const data = JSON.parse(b64urlDecode(payload)) as { u: string; exp: number };
    return data.exp > Date.now() && data.u === process.env.APP_USERNAME;
  } catch {
    return false;
  }
}

export function checkCredentials(username: string, password: string): boolean {
  const u = process.env.APP_USERNAME;
  const p = process.env.APP_PASSWORD;
  if (!u || !p) return false;
  // compara tudo para não vazar qual campo errou pelo tempo de resposta
  const okU = safeEqual(username.trim().toLowerCase(), u.trim().toLowerCase());
  const okP = safeEqual(password, p);
  return okU && okP;
}
