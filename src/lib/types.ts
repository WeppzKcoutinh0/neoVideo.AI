export type Product = {
  url: string;
  source: string; // "Mercado Livre", "Shopee", "Amazon", domínio...
  title: string;
  price: number | null;
  originalPrice: number | null;
  currency: string;
  description: string;
  images: string[];
};

export type VideoScript = {
  hook: string; // frase de abertura (até ~6 palavras)
  shortTitle: string; // nome curto do produto
  benefits: string[]; // 3 benefícios curtos
  priceLine: string; // ex: "Só R$ 89,90"
  cta: string; // chamada final
  narration: string; // texto narrado (~35 palavras)
  caption: string; // legenda para o post
  hashtags: string[];
};

export type ThemeId = "neon" | "clean" | "sunset";
