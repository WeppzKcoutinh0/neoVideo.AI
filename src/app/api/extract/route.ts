import { extractProduct } from "@/lib/extract";

export const maxDuration = 60;

export async function POST(request: Request) {
  const { url } = (await request.json().catch(() => ({}))) as { url?: string };
  if (!url) return Response.json({ error: "Cole o link do produto." }, { status: 400 });
  try {
    const product = await extractProduct(url);
    return Response.json({ product });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Erro ao ler o produto." },
      { status: 422 },
    );
  }
}
