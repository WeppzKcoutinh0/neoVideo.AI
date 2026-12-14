import * as cheerio from "cheerio";
import type { Product } from "./types";
import { geminiJSON } from "./gemini";

const BROWSER_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
// Muitas lojas entregam as metatags completas para robôs de pré-visualização de links
const PREVIEW_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

export function assertPublicUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new Error("Link inválido. Cole o endereço completo do produto (começando com https://).");
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error("O link precisa começar com http ou https.");
  const h = u.hostname.toLowerCase();
  if (
    h === "localhost" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) ||
    h === "[::1]"
  ) {
    throw new Error("Endereço não permitido.");
  }
  return u;
}

function sourceName(host: string): string {
  if (/mercadoli(vre|bre)|mlstatic|meli\.la/.test(host)) return "Mercado Livre";
  if (/shopee/.test(host)) return "Shopee";
  if (/amazon|amzn/.test(host)) return "Amazon";
  if (/magazineluiza|magalu/.test(host)) return "Magalu";
  if (/aliexpress/.test(host)) return "AliExpress";
  if (/shein/.test(host)) return "Shein";
  return host.replace(/^www\./, "");
}

function parsePrice(v: unknown): number | null {
  if (v == null) return null;
  if (typeof v === "number") return isFinite(v) && v > 0 ? v : null;
  let s = String(v).replace(/[^\d.,]/g, "");
  if (!s) return null;
  // "1.299,90" -> 1299.90 | "1299.90" -> 1299.90 | "1,299.90" -> 1299.90
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
  else if (lastDot > lastComma && lastComma !== -1) s = s.replace(/,/g, "");
  else if (lastDot !== -1 && s.length - lastDot - 1 === 3 && lastComma === -1) s = s.replace(/\./g, "");
  const n = parseFloat(s);
  return isFinite(n) && n > 0 ? n : null;
}

function cleanText(s?: string | null): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

function absolutize(src: string, base: string): string | null {
  if (!src || src.startsWith("data:")) return null;
  try {
    return new URL(src.startsWith("//") ? "https:" + src : src, base).toString();
  } catch {
    return null;
  }
}

function upgradeImage(u: string): string {
  // Mercado Livre: troca miniaturas pela versão grande
  if (/mlstatic\.com/.test(u)) {
    return u.replace(/-[A-Z]\.(webp|jpg|jpeg|png)/i, "-F.$1").replace(/D_Q_NP_\d+/, "D_NQ_NP_2X");
  }
  // Amazon: remove sufixo de redimensionamento
  if (/media-amazon|images-amazon/.test(u)) return u.replace(/\._[^/]*_\./, ".");
  // Shopee: remove sufixo _tn (thumbnail)
  if (/susercontent|shopee/.test(u)) return u.replace(/_tn$/, "");
  return u;
}

async function fetchHtml(url: string, ua: string) {
  const res = await fetch(url, {
    headers: {
      "user-agent": ua,
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "pt-BR,pt;q=0.9,en;q=0.8",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(15_000),
  });
  const html = await res.text();
  return { html, finalUrl: res.url || url, status: res.status };
}

type Partial = Omit<Product, "url" | "source"> & { url?: string };

function emptyPartial(): Partial {
  return { title: "", price: null, originalPrice: null, currency: "BRL", description: "", images: [] };
}

function mergeInto(a: Partial, b: Partial) {
  if (!a.title && b.title) a.title = b.title;
  if (a.price == null && b.price != null) a.price = b.price;
  if (a.originalPrice == null && b.originalPrice != null) a.originalPrice = b.originalPrice;
  if (!a.description && b.description) a.description = b.description;
  if (b.currency && a.currency === "BRL" && b.currency !== "BRL" && a.price == null) a.currency = b.currency;
  a.images.push(...b.images);
}

function parseHtml(html: string, baseUrl: string): Partial {
  const $ = cheerio.load(html);
  const out = emptyPartial();
  const meta = (sel: string) => cleanText($(sel).attr("content"));

  // 1) JSON-LD (schema.org Product) — o dado mais confiável quando existe
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const raw = JSON.parse($(el).contents().text());
      const nodes: unknown[] = Array.isArray(raw) ? raw : raw?.["@graph"] ?? [raw];
      for (const n of nodes as Record<string, unknown>[]) {
        const t = n?.["@type"];
        const isProduct = t === "Product" || (Array.isArray(t) && t.includes("Product"));
        if (!isProduct) continue;
        out.title ||= cleanText(n.name as string);
        out.description ||= cleanText(n.description as string);
        const imgs = n.image;
        const arr = Array.isArray(imgs) ? imgs : imgs ? [imgs] : [];
        for (const i of arr) {
          const src = typeof i === "string" ? i : (i as { url?: string })?.url;
          const abs = src && absolutize(src, baseUrl);
          if (abs) out.images.push(abs);
        }
        const offersRaw = n.offers as Record<string, unknown> | Record<string, unknown>[] | undefined;
        const offers = Array.isArray(offersRaw) ? offersRaw[0] : offersRaw;
        if (offers) {
          out.price ??= parsePrice(offers.price ?? offers.lowPrice);
          if (offers.priceCurrency) out.currency = String(offers.priceCurrency);
        }
      }
    } catch {
      /* JSON inválido, ignora */
    }
  });

  // 2) Open Graph / metatags
  out.title ||= meta('meta[property="og:title"]') || meta('meta[name="twitter:title"]') || cleanText($("title").first().text());
  out.description ||= meta('meta[property="og:description"]') || meta('meta[name="description"]');
  out.price ??=
    parsePrice(meta('meta[property="product:price:amount"]')) ??
    parsePrice(meta('meta[property="og:price:amount"]')) ??
    parsePrice(meta('meta[itemprop="price"]')) ??
    parsePrice($('[itemprop="price"]').first().attr("content"));
  const cur = meta('meta[property="product:price:currency"]') || meta('meta[property="og:price:currency"]');
  if (cur) out.currency = cur;
  $('meta[property="og:image"], meta[property="og:image:secure_url"], meta[name="twitter:image"]').each((_, el) => {
    const abs = absolutize($(el).attr("content") ?? "", baseUrl);
    if (abs) out.images.push(abs);
  });

  // 3) Seletores específicos das lojas mais usadas
  // Mercado Livre
  if (!out.title) out.title = cleanText($("h1.ui-pdp-title").text());
  if (out.price == null) {
    const frac = $(".ui-pdp-price__second-line .andes-money-amount__fraction").first().text();
    const cents = $(".ui-pdp-price__second-line .andes-money-amount__cents").first().text();
    if (frac) out.price = parsePrice(`${frac},${cents || "00"}`);
  }
  if (out.originalPrice == null) {
    const prev = $(".ui-pdp-price__original-value .andes-money-amount__fraction").first().text();
    const prevC = $(".ui-pdp-price__original-value .andes-money-amount__cents").first().text();
    if (prev) out.originalPrice = parsePrice(`${prev},${prevC || "00"}`);
  }
  $(".ui-pdp-gallery img, figure.ui-pdp-gallery__figure img").each((_, el) => {
    const src = $(el).attr("data-zoom") || $(el).attr("data-src") || $(el).attr("src") || "";
    const abs = absolutize(src, baseUrl);
    if (abs) out.images.push(abs);
  });
  if (!out.description) out.description = cleanText($(".ui-pdp-description__content").text()).slice(0, 1500);

  // Amazon
  if (!out.title) out.title = cleanText($("#productTitle").text());
  if (out.price == null) out.price = parsePrice($(".a-price .a-offscreen").first().text());
  const dyn = $("#landingImage").attr("data-a-dynamic-image");
  if (dyn) {
    try {
      out.images.push(...Object.keys(JSON.parse(dyn)));
    } catch {}
  }
  const hi = $("#landingImage").attr("data-old-hires");
  if (hi) out.images.push(hi);
  if (!out.description) {
    out.description = $("#feature-bullets li")
      .map((_, el) => cleanText($(el).text()))
      .get()
      .join(" • ")
      .slice(0, 1500);
  }

  // Imagens grandes genéricas da página, se ainda faltar
  if (out.images.length < 3) {
    $("img").each((_, el) => {
      const w = Number($(el).attr("width") ?? 0);
      const src = $(el).attr("data-zoom") || $(el).attr("data-src") || $(el).attr("src") || "";
      if (!src || /sprite|logo|icon|avatar|banner|pixel|\.svg|\.gif/i.test(src)) return;
      if (w && w < 250) return;
      const abs = absolutize(src, baseUrl);
      if (abs && out.images.length < 12) out.images.push(abs);
    });
  }

  return out;
}

async function mercadoLivreApi(url: string, html: string): Promise<Partial | null> {
  const m = /(MLB|MLA|MLM|MLC|MCO)-?(\d{6,})/i.exec(url) ?? /"item_id":"(MLB)(\d+)"/.exec(html);
  if (!m) return null;
  const id = `${m[1].toUpperCase()}${m[2]}`;
  try {
    const res = await fetch(`https://api.mercadolibre.com/items/${id}`, {
      signal: AbortSignal.timeout(10_000),
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      title?: string;
      price?: number;
      original_price?: number | null;
      currency_id?: string;
      pictures?: { secure_url?: string; url?: string }[];
    };
    const out = emptyPartial();
    out.title = cleanText(j.title);
    out.price = j.price ?? null;
    out.originalPrice = j.original_price ?? null;
    out.currency = j.currency_id ?? "BRL";
    out.images = (j.pictures ?? []).map((p) => p.secure_url || p.url || "").filter(Boolean);
    try {
      const d = await fetch(`https://api.mercadolibre.com/items/${id}/description`, {
        signal: AbortSignal.timeout(8_000),
      });
      if (d.ok) out.description = cleanText(((await d.json()) as { plain_text?: string }).plain_text).slice(0, 1500);
    } catch {}
    return out;
  } catch {
    return null;
  }
}

async function shopeeApi(url: string): Promise<Partial | null> {
  const m = /i\.(\d+)\.(\d+)/.exec(url) ?? /product\/(\d+)\/(\d+)/.exec(url);
  if (!m) return null;
  const [, shopId, itemId] = m;
  const host = new URL(url).hostname.includes("shopee") ? new URL(url).hostname : "shopee.com.br";
  try {
    const res = await fetch(`https://${host}/api/v4/item/get?itemid=${itemId}&shopid=${shopId}`, {
      headers: {
        "user-agent": BROWSER_UA,
        "x-api-source": "pc",
        referer: url,
        accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as {
      data?: {
        name?: string;
        price?: number;
        price_before_discount?: number;
        description?: string;
        images?: string[];
      } | null;
    };
    const d = j.data;
    if (!d?.name) return null;
    const out = emptyPartial();
    out.title = cleanText(d.name);
    out.price = d.price ? d.price / 100000 : null;
    out.originalPrice = d.price_before_discount ? d.price_before_discount / 100000 : null;
    out.description = cleanText(d.description).slice(0, 1500);
    out.images = (d.images ?? []).map((h) => `https://down-br.img.susercontent.com/file/${h}`);
    return out;
  } catch {
    return null;
  }
}

/** Usa o Gemini para ler o texto da página quando os métodos normais não acham o produto. */
async function aiExtract(html: string, pageUrl: string): Promise<Partial | null> {
  const $ = cheerio.load(html);
  $("script:not([type='application/ld+json']), style, noscript, svg").remove();
  const text = cleanText($("body").text()).slice(0, 12000);
  if (text.length < 200) return null;
  const r = await geminiJSON<{ title?: string; price?: number | string; originalPrice?: number | string; description?: string }>(
    `Você recebe o texto de uma página de produto de e-commerce (${pageUrl}).
Extraia e responda SOMENTE em JSON: {"title": string, "price": number|null, "originalPrice": number|null, "description": string (até 400 caracteres, em português)}.
Use o preço atual de venda (à vista). Se não souber, use null.

TEXTO:
${text}`,
  );
  if (!r) return null;
  const out = emptyPartial();
  out.title = cleanText(r.title);
  out.price = parsePrice(r.price);
  out.originalPrice = parsePrice(r.originalPrice);
  out.description = cleanText(r.description);
  return out;
}

export async function extractProduct(rawUrl: string): Promise<Product> {
  const u = assertPublicUrl(rawUrl);
  let finalUrl = u.toString();
  const acc = emptyPartial();
  let html = "";

  // Página com navegador "normal"
  try {
    const r = await fetchHtml(finalUrl, BROWSER_UA);
    finalUrl = r.finalUrl;
    html = r.html;
    if (r.status < 400) mergeInto(acc, parseHtml(html, finalUrl));
  } catch {
    /* tenta os outros métodos */
  }

  const host = new URL(finalUrl).hostname;
  const source = sourceName(host);

  // APIs das lojas
  if (source === "Mercado Livre") {
    const api = await mercadoLivreApi(finalUrl, html);
    if (api) {
      // a API é mais precisa: sobrescreve preço e fotos
      acc.title = api.title || acc.title;
      acc.price = api.price ?? acc.price;
      acc.originalPrice = api.originalPrice ?? acc.originalPrice;
      acc.images = [...api.images, ...acc.images];
      acc.description = api.description || acc.description;
    }
  }
  if (source === "Shopee") {
    const api = await shopeeApi(finalUrl);
    if (api) mergeInto(acc, api);
  }

  // Segunda tentativa como "robô de pré-visualização" (WhatsApp/Facebook)
  if (!acc.title || acc.images.length === 0 || acc.price == null) {
    try {
      const r = await fetchHtml(finalUrl, PREVIEW_UA);
      if (r.status < 400) {
        mergeInto(acc, parseHtml(r.html, r.finalUrl));
        if (!html) html = r.html;
      }
    } catch {}
  }

  // Último recurso: IA lê a página
  if ((!acc.title || acc.price == null) && html) {
    const ai = await aiExtract(html, finalUrl);
    if (ai) mergeInto(acc, ai);
  }

  const seen = new Set<string>();
  const images = acc.images
    .map(upgradeImage)
    .filter((i) => {
      const key = i.replace(/[?#].*$/, "");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 10);

  // Remove sufixos comuns do título ("| Mercado Livre", " - Shopee Brasil")
  const title = acc.title.replace(/\s*[|\-–]\s*(Mercado Livre|MercadoLivre|Shopee.*|Amazon\.com\.br.*|Magalu.*)$/i, "").trim();

  if (!title && images.length === 0) {
    throw new Error(
      `Não consegui ler esse produto automaticamente${source === "Shopee" ? " (a Shopee costuma bloquear leituras automáticas)" : ""}. Você pode preencher os dados e enviar as fotos manualmente.`,
    );
  }

  return {
    url: finalUrl,
    source,
    title,
    price: acc.price,
    originalPrice: acc.originalPrice && acc.price && acc.originalPrice > acc.price ? acc.originalPrice : null,
    currency: acc.currency || "BRL",
    description: acc.description,
    images,
  };
}
