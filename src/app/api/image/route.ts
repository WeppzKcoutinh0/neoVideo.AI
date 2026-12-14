import { assertPublicUrl } from "@/lib/extract";

// Proxy de imagens: permite desenhar as fotos das lojas no <canvas> do vídeo
// sem bloqueio de CORS.
export async function GET(request: Request) {
  const src = new URL(request.url).searchParams.get("url");
  if (!src) return new Response("faltou url", { status: 400 });
  let target: URL;
  try {
    target = assertPublicUrl(src);
  } catch {
    return new Response("url inválida", { status: 400 });
  }
  try {
    const res = await fetch(target, {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
        referer: `${target.protocol}//${target.hostname}/`,
      },
      signal: AbortSignal.timeout(15_000),
    });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) {
      return new Response("imagem indisponível", { status: 502 });
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 12 * 1024 * 1024) return new Response("imagem grande demais", { status: 413 });
    return new Response(buf, {
      headers: {
        "content-type": type,
        "cache-control": "private, max-age=86400",
      },
    });
  } catch {
    return new Response("falha ao baixar imagem", { status: 502 });
  }
}
