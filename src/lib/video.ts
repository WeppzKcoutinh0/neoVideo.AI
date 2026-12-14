"use client";

// Motor de vídeo: desenha cada quadro num <canvas> (1080x1920) e grava com
// MediaRecorder direto no aparelho. Grátis, sem servidor e sem limite de uso.

import type { ThemeId, VideoScript } from "./types";

export const W = 1080;
export const H = 1920;
const FONT = `system-ui, -apple-system, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

export type Theme = {
  bg: string;
  bg2: string;
  a1: string;
  a2: string;
  text: string;
  sub: string;
  card: string;
  dark: boolean;
};

export const THEMES: Record<ThemeId, Theme> = {
  neon: { bg: "#04050b", bg2: "#0b0920", a1: "#22e4ff", a2: "#b14dff", text: "#ffffff", sub: "rgba(255,255,255,.72)", card: "#ffffff", dark: true },
  clean: { bg: "#f5f5f7", bg2: "#e8e8ed", a1: "#0071e3", a2: "#5e5ce6", text: "#1d1d1f", sub: "rgba(29,29,31,.65)", card: "#ffffff", dark: false },
  sunset: { bg: "#12060d", bg2: "#2a0b1c", a1: "#ff8a3d", a2: "#ff2e88", text: "#ffffff", sub: "rgba(255,255,255,.75)", card: "#ffffff", dark: true },
};

export type Scene = {
  images: HTMLImageElement[];
  blurred: HTMLCanvasElement[];
  script: VideoScript;
  price: number | null;
  originalPrice: number | null;
  source: string;
  theme: ThemeId;
  duration: number;
};

// ---------- utilidades ----------
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const easeInOut = (t: number) => {
  t = clamp(t);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
const easeBack = (t: number) => {
  t = clamp(t);
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export function brl(n: number | null) {
  if (n == null) return "";
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

/** Ajusta o tamanho da fonte para o texto caber em até `maxLines` linhas. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, maxLines: number, weight = 800) {
  let s = size;
  let lines: string[] = [];
  while (s > 28) {
    ctx.font = `${weight} ${s}px ${FONT}`;
    lines = wrap(ctx, text, maxW);
    if (lines.length <= maxLines) break;
    s -= 4;
  }
  return { size: s, lines };
}

export async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("img"));
    img.src = src;
  });
}

/** Fundo desfocado pré-calculado (desfoque barato: reduz e amplia). */
export function makeBlurred(img: HTMLImageElement): HTMLCanvasElement {
  const small = document.createElement("canvas");
  small.width = 27;
  small.height = 48;
  const s = small.getContext("2d")!;
  const r = Math.max(small.width / img.naturalWidth, small.height / img.naturalHeight);
  const w = img.naturalWidth * r, h = img.naturalHeight * r;
  s.drawImage(img, (small.width - w) / 2, (small.height - h) / 2, w, h);
  const big = document.createElement("canvas");
  big.width = 270;
  big.height = 480;
  const b = big.getContext("2d")!;
  b.imageSmoothingEnabled = true;
  b.imageSmoothingQuality = "high";
  b.drawImage(small, 0, 0, big.width, big.height);
  return big;
}

// ---------- linha do tempo ----------
export function timeline(d: number, nImages: number) {
  const intro = Math.min(2.6, d * 0.2);
  const cta = Math.min(2.4, d * 0.16);
  const price = Math.min(2.8, d * 0.2);
  const galleryStart = intro;
  const galleryEnd = d - cta - price;
  const n = Math.max(1, Math.min(nImages, 4));
  const seg = (galleryEnd - galleryStart) / n;
  return { intro, galleryStart, galleryEnd, seg, n, priceStart: galleryEnd, ctaStart: d - cta };
}

// ---------- camadas ----------
function drawBackground(ctx: CanvasRenderingContext2D, sc: Scene, t: number, imgIndex: number) {
  const th = THEMES[sc.theme];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, th.bg);
  g.addColorStop(1, th.bg2);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const bl = sc.blurred[imgIndex % Math.max(1, sc.blurred.length)];
  if (bl) {
    ctx.save();
    ctx.globalAlpha = th.dark ? 0.42 : 0.35;
    const z = 1.15 + 0.05 * Math.sin(t * 0.6);
    ctx.drawImage(bl, (W - W * z) / 2, (H - H * z) / 2, W * z, H * z);
    ctx.restore();
    ctx.fillStyle = th.dark ? "rgba(4,5,11,.45)" : "rgba(245,245,247,.55)";
    ctx.fillRect(0, 0, W, H);
  }

  // luzes neon flutuantes
  ctx.save();
  ctx.globalCompositeOperation = th.dark ? "lighter" : "source-over";
  const orbs = [
    { x: 0.2 + 0.12 * Math.sin(t * 0.7), y: 0.18 + 0.05 * Math.cos(t * 0.5), r: 520, c: th.a1, a: th.dark ? 0.28 : 0.18 },
    { x: 0.85 + 0.08 * Math.cos(t * 0.6), y: 0.55 + 0.08 * Math.sin(t * 0.4), r: 600, c: th.a2, a: th.dark ? 0.26 : 0.14 },
    { x: 0.4 + 0.15 * Math.sin(t * 0.35 + 2), y: 0.92, r: 480, c: th.a1, a: th.dark ? 0.18 : 0.1 },
  ];
  for (const o of orbs) {
    const rg = ctx.createRadialGradient(o.x * W, o.y * H, 0, o.x * W, o.y * H, o.r);
    rg.addColorStop(0, hexA(o.c, o.a));
    rg.addColorStop(1, hexA(o.c, 0));
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();

  // feixes de luz diagonais
  if (th.dark) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 3; i++) {
      const p = ((t * 0.18 + i / 3) % 1) * (W + H) - H * 0.5;
      const lg = ctx.createLinearGradient(p - 140, 0, p + 140, 0);
      lg.addColorStop(0, "rgba(255,255,255,0)");
      lg.addColorStop(0.5, hexA(i % 2 ? th.a2 : th.a1, 0.07));
      lg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.save();
      ctx.transform(1, 0, -0.45, 1, 0, 0);
      ctx.fillStyle = lg;
      ctx.fillRect(p - 140, 0, 280, H);
      ctx.restore();
    }
    ctx.restore();
  }
}

function hexA(hex: string, a: number) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function drawProductCard(
  ctx: CanvasRenderingContext2D,
  sc: Scene,
  img: HTMLImageElement | undefined,
  cx: number,
  cy: number,
  size: number,
  zoom: number,
  alpha: number,
  pan = 0,
) {
  const th = THEMES[sc.theme];
  const x = cx - size / 2, y = cy - size / 2, r = size * 0.075;
  ctx.save();
  ctx.globalAlpha = alpha;
  // brilho neon atrás do cartão
  ctx.shadowColor = hexA(th.a1, th.dark ? 0.75 : 0.35);
  ctx.shadowBlur = 80;
  rr(ctx, x, y, size, size, r);
  ctx.fillStyle = th.card;
  ctx.fill();
  ctx.shadowBlur = 0;
  // borda em degradê
  const bg = ctx.createLinearGradient(x, y, x + size, y + size);
  bg.addColorStop(0, th.a1);
  bg.addColorStop(1, th.a2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = bg;
  rr(ctx, x, y, size, size, r);
  ctx.stroke();
  // foto (contain + zoom lento)
  rr(ctx, x + 3, y + 3, size - 6, size - 6, r - 3);
  ctx.clip();
  if (img) {
    const pad = size * 0.06;
    const box = size - pad * 2;
    const s = Math.min(box / img.naturalWidth, box / img.naturalHeight) * zoom;
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    ctx.drawImage(img, cx - w / 2 + pan, cy - h / 2, w, h);
  }
  ctx.restore();
}

function drawPill(ctx: CanvasRenderingContext2D, sc: Scene, text: string, cx: number, cy: number, alpha: number, icon = "✓") {
  const th = THEMES[sc.theme];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 52px ${FONT}`;
  const tw = ctx.measureText(text).width;
  const w = Math.min(W - 80, tw + 170), h = 112;
  const x = cx - w / 2, y = cy - h / 2;
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = th.dark ? "rgba(255,255,255,.1)" : "rgba(255,255,255,.85)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = th.dark ? "rgba(255,255,255,.28)" : "rgba(0,0,0,.08)";
  ctx.stroke();
  // ícone
  const ig = ctx.createLinearGradient(x, y, x + 90, y + 90);
  ig.addColorStop(0, th.a1);
  ig.addColorStop(1, th.a2);
  ctx.fillStyle = ig;
  ctx.beginPath();
  ctx.arc(x + 62, cy, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `800 38px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(icon, x + 62, cy + 2);
  ctx.fillStyle = th.text;
  ctx.font = `700 52px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillText(text, x + 118, cy + 2, w - 150);
  ctx.restore();
}

function drawBadge(ctx: CanvasRenderingContext2D, sc: Scene, text: string, x: number, y: number, alpha = 1) {
  const th = THEMES[sc.theme];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 36px ${FONT}`;
  const w = ctx.measureText(text).width + 60;
  rr(ctx, x - w / 2, y - 32, w, 64, 32);
  ctx.fillStyle = th.dark ? "rgba(255,255,255,.1)" : "rgba(0,0,0,.06)";
  ctx.fill();
  ctx.strokeStyle = hexA(th.a1, 0.6);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = th.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 1);
  ctx.restore();
}

function gradientText(ctx: CanvasRenderingContext2D, sc: Scene, lines: string[], size: number, cy: number, glow = 0) {
  const th = THEMES[sc.theme];
  ctx.save();
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lh = size * 1.08;
  const top = cy - ((lines.length - 1) * lh) / 2;
  const g = ctx.createLinearGradient(80, 0, W - 80, 0);
  g.addColorStop(0, th.a1);
  g.addColorStop(1, th.a2);
  lines.forEach((l, i) => {
    if (glow > 0) {
      ctx.shadowColor = hexA(th.a1, 0.9);
      ctx.shadowBlur = glow;
    }
    ctx.fillStyle = g;
    ctx.fillText(l, W / 2, top + i * lh);
  });
  ctx.restore();
}

function plainText(ctx: CanvasRenderingContext2D, color: string, lines: string[], size: number, cy: number, weight = 800, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = color;
  const lh = size * 1.12;
  const top = cy - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, top + i * lh));
  ctx.restore();
}

// ---------- quadro ----------
export function drawFrame(ctx: CanvasRenderingContext2D, sc: Scene, t: number) {
  const th = THEMES[sc.theme];
  const tl = timeline(sc.duration, sc.images.length);
  const imgs = sc.images;
  ctx.setTransform(ctx.canvas.width / W, 0, 0, ctx.canvas.height / H, 0, 0);
  const base = ctx.getTransform();

  // qual foto está em foco
  let imgIndex = 0;
  if (t >= tl.galleryStart && t < tl.galleryEnd) imgIndex = Math.floor((t - tl.galleryStart) / tl.seg);
  drawBackground(ctx, sc, t, imgIndex);
  ctx.setTransform(base);

  // selo da loja no topo
  drawBadge(ctx, sc, `🛍️  ${sc.source}`, W / 2, 150, easeOut(t / 0.6));

  if (t < tl.intro) {
    // ---- ABERTURA ----
    const p = t / tl.intro;
    const { size, lines } = fitText(ctx, sc.script.hook, W - 140, 104, 3, 900);
    const words = lines.join(" ").split(" ");
    // palavras aparecendo uma a uma
    const shown = Math.ceil(clamp(p / 0.45) * words.length);
    const vis = wrapWords(ctx, words.slice(0, shown), size);
    ctx.save();
    const s = 0.9 + 0.1 * easeBack(p / 0.25);
    ctx.translate(W / 2, 470);
    ctx.scale(s, s);
    ctx.translate(-W / 2, -470);
    gradientText(ctx, sc, vis, size, 470, 30);
    ctx.restore();
    drawProductCard(ctx, sc, imgs[0], W / 2, 1180, 820 * (0.85 + 0.15 * easeBack((t - 0.2) / 0.7)), 1 + 0.06 * p, easeOut((t - 0.15) / 0.5));
  } else if (t < tl.galleryEnd) {
    // ---- GALERIA + BENEFÍCIOS ----
    const local = (t - tl.galleryStart) % tl.seg;
    const p = local / tl.seg;
    const img = imgs[imgIndex % Math.max(1, imgs.length)];
    const enter = easeOut(local / 0.45);
    const dir = imgIndex % 2 ? -1 : 1;
    ctx.save();
    ctx.translate((1 - enter) * 300 * dir, 0);
    drawProductCard(ctx, sc, img, W / 2, 860, 900, 1 + 0.1 * easeInOut(p), enter, dir * 30 * (p - 0.5));
    ctx.restore();

    const { lines, size } = fitText(ctx, sc.script.shortTitle, W - 140, 72, 2);
    plainText(ctx, th.text, lines, size, 1440, 800, easeOut((t - tl.galleryStart) / 0.5));

    const benefit = sc.script.benefits[imgIndex % Math.max(1, sc.script.benefits.length)];
    if (benefit) {
      const a = easeOut((local - 0.2) / 0.4) * (1 - clamp((local - tl.seg + 0.25) / 0.25));
      ctx.save();
      ctx.translate(0, (1 - a) * 60);
      drawPill(ctx, sc, benefit, W / 2, 1640, a);
      ctx.restore();
    }
  } else if (t < tl.ctaStart) {
    // ---- PREÇO ----
    const local = t - tl.priceStart;
    const p = local / (tl.ctaStart - tl.priceStart);
    drawProductCard(ctx, sc, imgs[0], W / 2, 640, 640 * (0.9 + 0.1 * easeBack(local / 0.5)), 1.05, easeOut(local / 0.35));

    // selo OFERTA girando levemente
    ctx.save();
    ctx.translate(W / 2 + 270, 360);
    ctx.rotate(-0.18 + 0.05 * Math.sin(t * 6));
    const sc2 = easeBack((local - 0.2) / 0.4);
    ctx.scale(sc2, sc2);
    rr(ctx, -130, -50, 260, 100, 50);
    const og = ctx.createLinearGradient(-130, 0, 130, 0);
    og.addColorStop(0, th.a2);
    og.addColorStop(1, th.a1);
    ctx.fillStyle = og;
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = `900 44px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("OFERTA", 0, 2);
    ctx.restore();

    if (sc.originalPrice) {
      const a = easeOut((local - 0.15) / 0.4);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `600 56px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = th.sub;
      const txt = `De ${brl(sc.originalPrice)}`;
      ctx.fillText(txt, W / 2, 1110);
      const tw = ctx.measureText(txt).width;
      ctx.strokeStyle = hexA(th.a2, 0.9);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(W / 2 - tw / 2 - 10, 1112);
      ctx.lineTo(W / 2 - tw / 2 - 10 + (tw + 20) * easeOut((local - 0.4) / 0.3), 1112);
      ctx.stroke();
      ctx.restore();
    }

    const { lines, size } = fitText(ctx, sc.script.priceLine, W - 120, 150, 2, 900);
    const pop = easeBack((local - 0.3) / 0.45);
    ctx.save();
    ctx.translate(W / 2, 1320);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -1320);
    gradientText(ctx, sc, lines, size, 1320, 40 + 25 * Math.sin(t * 8));
    ctx.restore();

    const { lines: tl2, size: s2 } = fitText(ctx, sc.script.shortTitle, W - 160, 60, 2, 700);
    plainText(ctx, th.sub, tl2, s2, 1590, 700, easeOut((local - 0.6) / 0.4));
    void p;
  } else {
    // ---- CHAMADA FINAL ----
    const local = t - tl.ctaStart;
    drawProductCard(ctx, sc, imgs[Math.min(1, imgs.length - 1)] ?? imgs[0], W / 2, 700, 700, 1.02 + 0.03 * Math.sin(t * 3), easeOut(local / 0.35));
    const { lines, size } = fitText(ctx, sc.script.cta, W - 140, 100, 3, 900);
    ctx.save();
    const pop = easeBack(local / 0.45);
    ctx.translate(W / 2, 1300);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -1300);
    gradientText(ctx, sc, lines, size, 1300, 35);
    ctx.restore();
    // botão pulsando
    const pulse = 1 + 0.05 * Math.sin(t * 9);
    ctx.save();
    ctx.globalAlpha = easeOut((local - 0.3) / 0.4);
    ctx.translate(W / 2, 1610);
    ctx.scale(pulse, pulse);
    const bw = 620, bh = 140;
    rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
    const bgg = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    bgg.addColorStop(0, th.a1);
    bgg.addColorStop(1, th.a2);
    ctx.shadowColor = hexA(th.a1, 0.8);
    ctx.shadowBlur = 50;
    ctx.fillStyle = bgg;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff";
    ctx.font = `800 58px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("COMPRAR AGORA", 0, 3);
    ctx.restore();
    // seta
    ctx.save();
    ctx.globalAlpha = easeOut((local - 0.5) / 0.4);
    ctx.font = `90px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("👇", W / 2, 1800 + 18 * Math.sin(t * 7));
    ctx.restore();
  }

  // barra de progresso
  ctx.save();
  rr(ctx, 60, 60, W - 120, 8, 4);
  ctx.fillStyle = th.dark ? "rgba(255,255,255,.15)" : "rgba(0,0,0,.08)";
  ctx.fill();
  const pg = ctx.createLinearGradient(60, 0, W - 60, 0);
  pg.addColorStop(0, th.a1);
  pg.addColorStop(1, th.a2);
  rr(ctx, 60, 60, Math.max(8, (W - 120) * clamp(t / sc.duration)), 8, 4);
  ctx.fillStyle = pg;
  ctx.fill();
  ctx.restore();

  // fade de entrada/saída
  const fade = Math.max(1 - t / 0.25, (t - (sc.duration - 0.2)) / 0.2);
  if (fade > 0) {
    ctx.fillStyle = `rgba(0,0,0,${clamp(fade)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function wrapWords(ctx: CanvasRenderingContext2D, words: string[], size: number) {
  ctx.font = `900 ${size}px ${FONT}`;
  return wrap(ctx, words.join(" "), W - 140);
}

// ---------- capa ----------
export function drawCover(ctx: CanvasRenderingContext2D, sc: Scene, square = false) {
  const th = THEMES[sc.theme];
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (!square) {
    ctx.setTransform(cw / W, 0, 0, ch / H, 0, 0);
    drawBackground(ctx, sc, 1.3, 0);
    ctx.setTransform(cw / W, 0, 0, ch / H, 0, 0);
    drawBadge(ctx, sc, `🛍️  ${sc.source}`, W / 2, 150);
    const { size, lines } = fitText(ctx, sc.script.hook, W - 140, 100, 2, 900);
    gradientText(ctx, sc, lines, size, 360, 30);
    drawProductCard(ctx, sc, sc.images[0], W / 2, 980, 900, 1.04, 1);
    const pl = fitText(ctx, sc.script.priceLine, W - 140, 130, 1, 900);
    gradientText(ctx, sc, pl.lines, pl.size, 1600, 40);
    const st = fitText(ctx, sc.script.shortTitle, W - 160, 60, 2, 700);
    plainText(ctx, th.text, st.lines, st.size, 1770, 700);
    return;
  }
  // quadrada 1080x1080: reaproveita o mesmo layout dentro de uma área 1080x1080
  const S = cw / 1080;
  ctx.setTransform(S, 0, 0, S, 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 1080, 1080);
  ctx.clip();
  ctx.translate(0, -420);
  drawBackground(ctx, sc, 1.3, 0);
  ctx.restore();
  ctx.setTransform(S, 0, 0, S, 0, 0);
  drawProductCard(ctx, sc, sc.images[0], 540, 470, 720, 1.04, 1);
  const pl = fitText(ctx, sc.script.priceLine, 960, 110, 1, 900);
  ctx.save();
  ctx.translate(0, 950 - 1600);
  gradientText(ctx, sc, pl.lines, pl.size, 1600, 35);
  ctx.restore();
  drawBadgeAt(ctx, sc, sc.source, 540, 70);
}

function drawBadgeAt(ctx: CanvasRenderingContext2D, sc: Scene, text: string, x: number, y: number) {
  drawBadge(ctx, sc, `🛍️  ${text}`, x, y);
}

// ---------- trilha sonora sintetizada (grátis, sem direitos autorais) ----------
function scheduleMusic(ac: AudioContext, out: AudioNode, d: number, level: number) {
  const bpm = 116;
  const beat = 60 / bpm;
  const t0 = ac.currentTime + 0.05;
  const master = ac.createGain();
  master.gain.value = level;
  master.gain.setValueAtTime(level, t0 + d - 0.6);
  master.gain.linearRampToValueAtTime(0, t0 + d);
  master.connect(out);

  // ruído para chimbal
  const noise = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

  const chords = [
    [220, 261.63, 329.63], // Am
    [174.61, 220, 261.63], // F
    [261.63, 329.63, 392], // C
    [196, 246.94, 293.66], // G
  ];
  const bass = [110, 87.31, 130.81, 98];

  for (let b = 0; b * beat < d; b++) {
    const t = t0 + b * beat;
    // bumbo
    const k = ac.createOscillator();
    const kg = ac.createGain();
    k.frequency.setValueAtTime(140, t);
    k.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    kg.gain.setValueAtTime(0.9, t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    k.connect(kg).connect(master);
    k.start(t);
    k.stop(t + 0.3);
    // chimbal no contratempo
    const h = ac.createBufferSource();
    h.buffer = noise;
    const hf = ac.createBiquadFilter();
    hf.type = "highpass";
    hf.frequency.value = 7000;
    const hg = ac.createGain();
    const ht = t + beat / 2;
    hg.gain.setValueAtTime(0.18, ht);
    hg.gain.exponentialRampToValueAtTime(0.001, ht + 0.06);
    h.connect(hf).connect(hg).connect(master);
    h.start(ht);
    h.stop(ht + 0.08);

    // acordes a cada compasso
    if (b % 4 === 0) {
      const bar = Math.floor(b / 4) % 4;
      const len = beat * 4;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(900, t);
      lp.frequency.linearRampToValueAtTime(2200, t + len * 0.5);
      lp.frequency.linearRampToValueAtTime(900, t + len);
      const pg = ac.createGain();
      pg.gain.setValueAtTime(0.0001, t);
      pg.gain.exponentialRampToValueAtTime(0.11, t + 0.08);
      pg.gain.exponentialRampToValueAtTime(0.05, t + len - 0.05);
      pg.gain.linearRampToValueAtTime(0.0001, t + len);
      lp.connect(pg).connect(master);
      for (const f of chords[bar]) {
        for (const det of [-7, 7]) {
          const o = ac.createOscillator();
          o.type = "sawtooth";
          o.frequency.value = f;
          o.detune.value = det;
          o.connect(lp);
          o.start(t);
          o.stop(t + len);
        }
      }
      // baixo
      for (let i = 0; i < 4; i++) {
        const bt = t + i * beat + beat / 2;
        const bo = ac.createOscillator();
        bo.type = "triangle";
        bo.frequency.value = bass[bar];
        const bg = ac.createGain();
        bg.gain.setValueAtTime(0.35, bt);
        bg.gain.exponentialRampToValueAtTime(0.001, bt + beat * 0.45);
        bo.connect(bg).connect(master);
        bo.start(bt);
        bo.stop(bt + beat * 0.5);
      }
    }
  }
}

export function pickMime(): string {
  const options = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  if (typeof MediaRecorder === "undefined") return "";
  return options.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

export async function recordVideo(
  canvas: HTMLCanvasElement,
  sc: Scene,
  opts: { music: boolean; voice: ArrayBuffer | null; onProgress?: (p: number) => void },
): Promise<{ blob: Blob; mime: string }> {
  if (typeof MediaRecorder === "undefined" || !("captureStream" in canvas)) {
    throw new Error("Este navegador não consegue gravar vídeo. Use o Chrome (Android) ou Safari atualizado (iPhone).");
  }
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ac = new AC();
  await ac.resume();
  const dest = ac.createMediaStreamDestination();

  let voiceBuf: AudioBuffer | null = null;
  if (opts.voice) {
    try {
      voiceBuf = await ac.decodeAudioData(opts.voice.slice(0));
    } catch {
      voiceBuf = null;
    }
  }
  const d = sc.duration;
  if (opts.music) scheduleMusic(ac, dest, d, voiceBuf ? 0.22 : 0.5);
  if (voiceBuf) {
    const src = ac.createBufferSource();
    src.buffer = voiceBuf;
    const g = ac.createGain();
    g.gain.value = 1.15;
    src.connect(g).connect(dest);
    src.start(ac.currentTime + 0.35);
  }
  if (!opts.music && !voiceBuf) {
    // trilha silenciosa para manter o vídeo com faixa de áudio (melhor compatibilidade)
    const o = ac.createOscillator();
    const g = ac.createGain();
    g.gain.value = 0;
    o.connect(g).connect(dest);
    o.start();
    o.stop(ac.currentTime + d + 1);
  }

  const ctx = canvas.getContext("2d")!;
  const stream = (canvas as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(30);
  dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
  const mime = pickMime();
  const rec = new MediaRecorder(stream, {
    mimeType: mime || undefined,
    videoBitsPerSecond: 8_000_000,
    audioBitsPerSecond: 128_000,
  });
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((res) => (rec.onstop = () => res()));

  drawFrame(ctx, sc, 0);
  rec.start(250);
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = (performance.now() - start) / 1000;
      drawFrame(ctx, sc, Math.min(t, d));
      opts.onProgress?.(Math.min(1, t / d));
      if (t >= d) return resolve();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  rec.stop();
  await done;
  stream.getTracks().forEach((tr) => tr.stop());
  ac.close().catch(() => {});
  const type = (mime || "video/webm").split(";")[0];
  return { blob: new Blob(chunks, { type }), mime: type };
}
