import { geminiJSON } from "@/lib/gemini";
import type { Product, VideoScript } from "@/lib/types";

export const maxDuration = 60;

function brl(n: number | null) {
  if (n == null) return "";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function shorten(s: string, words: number) {
  return s.split(/\s+/).slice(0, words).join(" ");
}

/** Roteiro padrão (sem IA) para o app nunca ficar travado. */
function fallbackScript(p: Product): VideoScript {
  const short = shorten(p.title.replace(/[,|(].*$/, ""), 5);
  const price = p.price != null ? `Só ${brl(p.price)}` : "Preço imperdível";
  return {
    hook: "Você precisa ver isso!",
    shortTitle: short,
    benefits: ["Qualidade top", "Entrega rápida", "Ótimas avaliações"],
    priceLine: price,
    cta: "Toque no link e garanta o seu!",
    narration: `Olha só que achado: ${short}. Qualidade incrível, muito prático e com ótimas avaliações. ${price}. Toque no link e garanta o seu antes que acabe!`,
    caption: `🔥 ${p.title}\n\n${price}! Corre que é por tempo limitado.\n👉 Link na bio`,
    hashtags: ["achadinhos", "oferta", "promoção", "compras", "dica"],
  };
}

export async function POST(request: Request) {
  const { product, tone } = (await request.json().catch(() => ({}))) as {
    product?: Product;
    tone?: string;
  };
  if (!product) return Response.json({ error: "Produto ausente" }, { status: 400 });

  const prompt = `Você é um copywriter brasileiro especialista em vídeos curtos de venda (Reels, TikTok, Shorts) para "achadinhos".
Crie o roteiro de um vídeo vertical de 15 segundos para vender o produto abaixo. Tom: ${tone || "animado, direto, persuasivo, sem exageros falsos"}.

PRODUTO: ${product.title}
LOJA: ${product.source}
PREÇO: ${brl(product.price) || "não informado"}${product.originalPrice ? ` (antes ${brl(product.originalPrice)})` : ""}
DESCRIÇÃO: ${product.description.slice(0, 1200)}

Responda SOMENTE em JSON com este formato exato:
{
  "hook": "frase de abertura que prende atenção, até 6 palavras",
  "shortTitle": "nome curto e claro do produto, até 5 palavras",
  "benefits": ["benefício 1 (até 4 palavras)", "benefício 2", "benefício 3"],
  "priceLine": "linha de preço curta, ex: 'Só R$ 89,90' (use o preço real; se não houver, algo como 'Preço de achadinho')",
  "cta": "chamada final curta, até 6 palavras",
  "narration": "texto falado do vídeo, natural, 30 a 38 palavras, citando o produto, 1 ou 2 benefícios, o preço e a chamada final",
  "caption": "legenda do post com 2 a 4 linhas e emojis",
  "hashtags": ["5 a 8 hashtags sem o #, em minúsculas"]
}
Não invente características que não estejam na descrição.`;

  const ai = await geminiJSON<VideoScript>(prompt);
  const base = fallbackScript(product);
  const script: VideoScript = ai
    ? {
        hook: ai.hook || base.hook,
        shortTitle: ai.shortTitle || base.shortTitle,
        benefits: (ai.benefits?.length ? ai.benefits : base.benefits).slice(0, 3),
        priceLine: ai.priceLine || base.priceLine,
        cta: ai.cta || base.cta,
        narration: ai.narration || base.narration,
        caption: ai.caption || base.caption,
        hashtags: (ai.hashtags?.length ? ai.hashtags : base.hashtags).map((h) => h.replace(/^#/, "")),
      }
    : base;

  return Response.json({ script, ai: Boolean(ai) });
}
