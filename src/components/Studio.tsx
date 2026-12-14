"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Film,
  ImagePlus,
  Link2,
  Loader2,
  LogOut,
  Mic,
  Music2,
  Palette,
  PenLine,
  RefreshCw,
  Share2,
  Sparkles,
  Timer,
  Wand2,
  X,
} from "lucide-react";
import { Logo } from "./Logo";
import { InstallButton } from "./InstallButton";
import type { Product, ThemeId, VideoScript } from "@/lib/types";
import { H, W, THEMES, brl, drawCover, drawFrame, loadImage, makeBlurred, pickMime, recordVideo, type Scene } from "@/lib/video";

type Step = "idle" | "extract" | "script" | "ready";
type HistoryItem = { url: string; title: string; image?: string; at: number };

const ease = [0.16, 1, 0.3, 1] as const;

function proxied(src: string) {
  return src.startsWith("blob:") || src.startsWith("data:") ? src : `/api/image?url=${encodeURIComponent(src)}`;
}

function emptyProduct(url = ""): Product {
  return { url, source: "Minha loja", title: "", price: null, originalPrice: null, currency: "BRL", description: "", images: [] };
}

function extractUrl(text: string): string {
  const m = /(https?:\/\/[^\s]+)/i.exec(text);
  return m ? m[1] : text.trim();
}

export default function Studio() {
  const [url, setUrl] = useState("");
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [script, setScript] = useState<VideoScript | null>(null);
  const [aiUsed, setAiUsed] = useState(false);

  const [theme, setTheme] = useState<ThemeId>("neon");
  const [baseDuration, setBaseDuration] = useState(15);
  const [music, setMusic] = useState(true);
  const [voiceOn, setVoiceOn] = useState(true);
  const [voiceName, setVoiceName] = useState("Kore");
  const [voice, setVoice] = useState<{ buf: ArrayBuffer; url: string; dur: number } | null>(null);
  const [voiceState, setVoiceState] = useState<"off" | "loading" | "ok" | "fail">("off");

  const [assets, setAssets] = useState<{ images: HTMLImageElement[]; blurred: HTMLCanvasElement[] }>({ images: [], blurred: [] });
  const [recording, setRecording] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ url: string; blob: Blob; mime: string } | null>(null);
  const [covers, setCovers] = useState<{ story: string; square: string; storyBlob: Blob; squareBlob: Blob } | null>(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // ---------- histórico + link compartilhado para o app ----------
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- histórico salvo no aparelho
      setHistory(JSON.parse(localStorage.getItem("neo_history") ?? "[]"));
    } catch {}
    const sp = new URLSearchParams(window.location.search);
    const shared = sp.get("url") || sp.get("text") || "";
    if (shared) {
      const u = extractUrl(shared);
      setUrl(u);
      window.history.replaceState(null, "", "/");
      void analyze(u);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushHistory = (p: Product) => {
    const item: HistoryItem = { url: p.url, title: p.title, image: p.images[0], at: Date.now() };
    setHistory((h) => {
      const next = [item, ...h.filter((x) => x.url !== p.url)].slice(0, 12);
      try {
        localStorage.setItem("neo_history", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  // ---------- duração final ----------
  const duration = useMemo(() => {
    if (voice && voiceOn) return Math.min(20, Math.max(baseDuration, Math.ceil(voice.dur + 1.2)));
    return baseDuration;
  }, [voice, voiceOn, baseDuration]);

  const scene: Scene | null = useMemo(() => {
    if (!product || !script) return null;
    return {
      images: assets.images,
      blurred: assets.blurred,
      script,
      price: product.price,
      originalPrice: product.originalPrice,
      source: product.source,
      theme,
      duration,
    };
  }, [product, script, assets, theme, duration]);

  // ---------- carrega fotos escolhidas ----------
  useEffect(() => {
    let alive = true;
    (async () => {
      const imgs: HTMLImageElement[] = [];
      for (const s of selected.slice(0, 5)) {
        try {
          imgs.push(await loadImage(proxied(s)));
        } catch {}
      }
      if (!alive) return;
      setAssets({ images: imgs, blurred: imgs.map(makeBlurred) });
    })();
    return () => {
      alive = false;
    };
  }, [selected]);

  // ---------- prévia ao vivo ----------
  useEffect(() => {
    if (!scene || recording) return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    let raf = 0;
    const start = performance.now();
    const loop = () => {
      const t = ((performance.now() - start) / 1000) % scene.duration;
      drawFrame(ctx, scene, t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [scene, recording, result]);

  // ---------- narração ----------
  const makeVoice = useCallback(
    async (text: string, name = voiceName) => {
      setVoiceState("loading");
      setVoice((v) => {
        if (v) URL.revokeObjectURL(v.url);
        return null;
      });
      try {
        const res = await fetch("/api/voice", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, voice: name }),
        });
        const j = await res.json();
        if (!res.ok || !j.audio) throw new Error(j.error);
        const buf = await (await fetch(j.audio)).arrayBuffer();
        const blobUrl = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
        const dur = await new Promise<number>((resolve) => {
          const a = new Audio();
          a.preload = "metadata";
          a.onloadedmetadata = () => resolve(isFinite(a.duration) ? a.duration : 12);
          a.onerror = () => resolve(12);
          a.src = blobUrl;
        });
        setVoice({ buf, url: blobUrl, dur });
        setVoiceState("ok");
      } catch {
        setVoiceState("fail");
      }
    },
    [voiceName],
  );

  // ---------- fluxo principal ----------
  async function analyze(rawUrl?: string) {
    const target = extractUrl(rawUrl ?? url);
    if (!target) return;
    setError("");
    setResult(null);
    setCovers(null);
    setScript(null);
    setVoice(null);
    setVoiceState("off");
    setStep("extract");
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: target }),
      });
      if (res.status === 401) return (window.location.href = "/login");
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      const p: Product = j.product;
      setProduct(p);
      setSelected(p.images.slice(0, 5));
      pushHistory(p);
      await writeScript(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao ler o produto");
      setStep("idle");
    }
  }

  async function writeScript(p: Product) {
    setStep("script");
    const res = await fetch("/api/script", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ product: p }),
    });
    const j = await res.json();
    setScript(j.script);
    setAiUsed(Boolean(j.ai));
    setStep("ready");
    setTimeout(() => editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    if (voiceOn && j.script?.narration) void makeVoice(j.script.narration);
  }

  function manual() {
    const p = emptyProduct(extractUrl(url));
    setProduct(p);
    setSelected([]);
    setScript({
      hook: "Você precisa ver isso!",
      shortTitle: "Meu produto",
      benefits: ["Qualidade top", "Super prático", "Ótimo preço"],
      priceLine: "Preço de achadinho",
      cta: "Toque no link e garanta o seu!",
      narration: "Olha só esse achado! Qualidade top, super prático e com preço de achadinho. Toque no link e garanta o seu antes que acabe!",
      caption: "🔥 Achadinho do dia! Corre que é por tempo limitado. 👉 Link na bio",
      hashtags: ["achadinhos", "oferta", "promoção"],
    });
    setError("");
    setStep("ready");
    setTimeout(() => editorRef.current?.scrollIntoView({ behavior: "smooth" }), 150);
  }

  function onUpload(files: FileList | null) {
    if (!files?.length || !product) return;
    const urls = Array.from(files).map((f) => URL.createObjectURL(f));
    setProduct({ ...product, images: [...urls, ...product.images] });
    setSelected((s) => [...urls, ...s].slice(0, 5));
  }

  async function record() {
    if (!scene || !canvasRef.current || assets.images.length === 0) return;
    setRecording(true);
    setProgress(0);
    setResult((r) => {
      if (r) URL.revokeObjectURL(r.url);
      return null;
    });
    try {
      const out = await recordVideo(canvasRef.current, scene, {
        music,
        voice: voiceOn && voice ? voice.buf : null,
        onProgress: setProgress,
      });
      setResult({ url: URL.createObjectURL(out.blob), blob: out.blob, mime: out.mime });
      setRecording(false);
      await makeCovers();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao gravar o vídeo");
    } finally {
      setRecording(false);
    }
  }

  async function makeCovers() {
    if (!scene) return;
    const mk = async (w: number, h: number, square: boolean) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      drawCover(c.getContext("2d")!, scene, square);
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
      return { blob, url: URL.createObjectURL(blob) };
    };
    const story = await mk(W, H, false);
    const square = await mk(1080, 1080, true);
    setCovers({ story: story.url, square: square.url, storyBlob: story.blob, squareBlob: square.blob });
  }

  const fileName = (ext: string, suffix = "") =>
    `${(script?.shortTitle || "video").normalize("NFD").replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-").toLowerCase()}${suffix}.${ext}`;

  async function share(blob: Blob, name: string) {
    const file = new File([blob], name, { type: blob.type });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], text: captionText });
        return;
      } catch {
        return;
      }
    }
    download(URL.createObjectURL(blob), name);
  }

  function download(href: string, name: string) {
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  const captionText = script ? `${script.caption}\n\n${script.hashtags.map((h) => `#${h}`).join(" ")}` : "";

  async function logout() {
    await fetch("/api/login", { method: "DELETE" });
    window.location.href = "/login";
  }

  const loading = step === "extract" || step === "script";
  const ext = result?.mime.includes("mp4") ? "mp4" : "webm";

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-28 pt-[max(env(safe-area-inset-top),16px)]">
      {/* Topo */}
      <header className="sticky top-0 z-30 -mx-4 mb-6 flex items-center justify-between px-4 py-3 backdrop-blur-xl [background:linear-gradient(#030409cc,#03040900)]">
        <Logo />
        <div className="flex items-center gap-2">
          <InstallButton compact />
          <button onClick={logout} aria-label="Sair" className="glass grid h-9 w-9 place-items-center rounded-full text-white/70 hover:text-white">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Hero */}
      <motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }} className="mb-6 text-center">
        <div className="mx-auto mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-white/70">
          <Sparkles className="h-3.5 w-3.5 text-neon-cyan" /> IA grátis • vídeo em segundos
        </div>
        <h1 className="text-[38px] font-semibold leading-[1.05] tracking-tight sm:text-5xl">
          Do link ao <span className="text-gradient">vídeo que vende</span>
        </h1>
        <p className="mx-auto mt-3 max-w-md text-[15px] text-white/55">
          Cole o link do Mercado Livre, Shopee, Amazon ou qualquer loja. A IA monta roteiro, narração, vídeo e capa.
        </p>
      </motion.section>

      {/* Entrada do link */}
      <motion.form
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.1, ease }}
        onSubmit={(e) => {
          e.preventDefault();
          void analyze();
        }}
        className="glass beam rounded-[28px] p-3"
      >
        <div className="flex items-center gap-2 rounded-2xl bg-black/30 px-3 ring-1 ring-white/10 focus-within:ring-neon-cyan/50">
          <Link2 className="h-5 w-5 shrink-0 text-white/40" />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Cole o link do produto aqui"
            inputMode="url"
            className="h-14 w-full min-w-0 bg-transparent outline-none placeholder:text-white/35"
          />
          <button
            type="button"
            onClick={async () => {
              try {
                const t = await navigator.clipboard.readText();
                if (t) setUrl(extractUrl(t));
              } catch {}
            }}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm text-white/80 active:scale-95"
          >
            <ClipboardPaste className="h-4 w-4" /> Colar
          </button>
        </div>
        <button
          disabled={loading || !url.trim()}
          className="btn-neon mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold text-white transition active:scale-[.98] disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Wand2 className="h-5 w-5" />}
          {loading ? "Criando..." : "Criar vídeo com IA"}
        </button>
        <button type="button" onClick={manual} className="mt-2 w-full py-2 text-sm text-white/45 hover:text-white/80">
          ou preencher manualmente
        </button>
      </motion.form>

      {/* Progresso */}
      <AnimatePresence>
        {loading && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="glass mt-4 space-y-3 rounded-3xl p-5">
              {[
                { k: "extract", label: "Lendo fotos, preço e descrição" },
                { k: "script", label: "IA escrevendo o roteiro de venda" },
              ].map((s, i) => {
                const done = step === "script" && i === 0;
                const active = step === s.k;
                return (
                  <div key={s.k} className="flex items-center gap-3 text-[15px]">
                    <div
                      className={`grid h-7 w-7 place-items-center rounded-full ${done ? "bg-emerald-400/20 text-emerald-300" : active ? "bg-neon-cyan/15 text-neon-cyan" : "bg-white/5 text-white/30"}`}
                    >
                      {done ? <Check className="h-4 w-4" /> : active ? <Loader2 className="h-4 w-4 animate-spin" /> : i + 1}
                    </div>
                    <span className={active ? "shimmer font-medium" : done ? "text-white/70" : "text-white/35"}>{s.label}</span>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="mt-4 rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">
          <div className="flex items-start gap-2">
            <X className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              {error}
              <button onClick={manual} className="mt-2 block font-medium text-white underline underline-offset-4">
                Preencher os dados manualmente
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* Histórico */}
      {step === "idle" && !product && history.length > 0 && (
        <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-8">
          <h2 className="mb-3 px-1 text-sm font-medium text-white/50">Recentes</h2>
          <div className="space-y-2">
            {history.map((h) => (
              <button
                key={h.url}
                onClick={() => {
                  setUrl(h.url);
                  void analyze(h.url);
                }}
                className="glass flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition hover:bg-white/10 active:scale-[.99]"
              >
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white">
                  {h.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={proxied(h.image)} alt="" className="h-full w-full object-contain" />
                  )}
                </div>
                <span className="line-clamp-2 text-sm text-white/80">{h.title || h.url}</span>
              </button>
            ))}
          </div>
        </motion.section>
      )}

      {/* Editor */}
      {product && script && step === "ready" && (
        <div ref={editorRef} className="scroll-mt-20">
          <Section title="Produto" icon={<PenLine className="h-4 w-4" />} delay={0}>
            <Field label="Nome">
              <textarea
                rows={2}
                value={product.title}
                onChange={(e) => setProduct({ ...product, title: e.target.value })}
                className="input resize-none"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Preço (R$)">
                <input
                  inputMode="decimal"
                  value={product.price ?? ""}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value.replace(",", "."));
                    setProduct({ ...product, price: isFinite(v) ? v : null });
                  }}
                  className="input"
                />
              </Field>
              <Field label="Preço antigo (R$)">
                <input
                  inputMode="decimal"
                  value={product.originalPrice ?? ""}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value.replace(",", "."));
                    setProduct({ ...product, originalPrice: isFinite(v) ? v : null });
                  }}
                  className="input"
                />
              </Field>
            </div>
            {product.description && (
              <details className="rounded-2xl bg-white/[.03] p-3 text-sm text-white/60 ring-1 ring-white/5">
                <summary className="cursor-pointer text-white/70">Descrição</summary>
                <p className="mt-2 whitespace-pre-line">{product.description}</p>
              </details>
            )}

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-white/45">Fotos do vídeo ({selected.length}/5)</span>
                <button onClick={() => fileRef.current?.click()} className="flex items-center gap-1.5 text-sm text-neon-cyan">
                  <ImagePlus className="h-4 w-4" /> Enviar fotos
                </button>
                <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onUpload(e.target.files)} />
              </div>
              {product.images.length === 0 ? (
                <button
                  onClick={() => fileRef.current?.click()}
                  className="grid h-28 w-full place-items-center rounded-2xl border border-dashed border-white/15 text-sm text-white/50"
                >
                  Toque para enviar fotos do produto
                </button>
              ) : (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                  {product.images.map((img) => {
                    const idx = selected.indexOf(img);
                    const on = idx >= 0;
                    return (
                      <button
                        key={img}
                        onClick={() =>
                          setSelected((s) => (on ? s.filter((x) => x !== img) : s.length >= 5 ? s : [...s, img]))
                        }
                        className={`relative aspect-square overflow-hidden rounded-2xl bg-white transition ${on ? "ring-2 ring-neon-cyan shadow-[0_0_20px_-4px_#22e4ff]" : "opacity-45"}`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={proxied(img)} alt="" className="h-full w-full object-contain" loading="lazy" />
                        {on && (
                          <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-neon-cyan text-[11px] font-bold text-black">
                            {idx + 1}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </Section>

          <Section
            title="Roteiro"
            icon={<Sparkles className="h-4 w-4" />}
            delay={0.05}
            right={
              <button
                onClick={() => writeScript(product)}
                className="flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1.5 text-xs text-white/70 hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Nova versão
              </button>
            }
          >
            {!aiUsed && (
              <p className="rounded-xl bg-amber-400/10 px-3 py-2 text-xs text-amber-200/90">
                Roteiro padrão. Toque em “Nova versão” para a IA criar um roteiro (precisa da chave GEMINI_API_KEY na Vercel).
              </p>
            )}
            <Field label="Abertura">
              <input value={script.hook} onChange={(e) => setScript({ ...script, hook: e.target.value })} className="input" />
            </Field>
            <Field label="Nome curto">
              <input value={script.shortTitle} onChange={(e) => setScript({ ...script, shortTitle: e.target.value })} className="input" />
            </Field>
            <Field label="Benefícios">
              <div className="space-y-2">
                {script.benefits.map((b, i) => (
                  <input
                    key={i}
                    value={b}
                    onChange={(e) => {
                      const benefits = [...script.benefits];
                      benefits[i] = e.target.value;
                      setScript({ ...script, benefits });
                    }}
                    className="input"
                  />
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Preço no vídeo">
                <input value={script.priceLine} onChange={(e) => setScript({ ...script, priceLine: e.target.value })} className="input" />
              </Field>
              <Field label="Chamada final">
                <input value={script.cta} onChange={(e) => setScript({ ...script, cta: e.target.value })} className="input" />
              </Field>
            </div>
            {product.price != null && !script.priceLine.includes(brl(product.price).replace(/\s/g, " ").slice(0, 4)) && (
              <button
                onClick={() => setScript({ ...script, priceLine: `Só ${brl(product.price)}` })}
                className="text-xs text-neon-cyan"
              >
                Usar preço atual: {brl(product.price)}
              </button>
            )}
          </Section>

          <Section title="Estilo do vídeo" icon={<Palette className="h-4 w-4" />} delay={0.1}>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(THEMES) as ThemeId[]).map((id) => (
                <button
                  key={id}
                  onClick={() => setTheme(id)}
                  className={`rounded-2xl p-3 text-sm capitalize ring-1 transition ${theme === id ? "bg-white/10 ring-neon-cyan" : "bg-white/[.03] ring-white/10"}`}
                >
                  <div
                    className="mx-auto mb-2 h-8 w-8 rounded-full"
                    style={{ background: `linear-gradient(135deg, ${THEMES[id].a1}, ${THEMES[id].a2})`, boxShadow: `0 0 16px ${THEMES[id].a1}` }}
                  />
                  {id === "neon" ? "Neon" : id === "clean" ? "Clean" : "Sunset"}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm text-white/70">
                <Timer className="h-4 w-4" /> Duração
              </span>
              <div className="flex rounded-full bg-white/5 p-1 ring-1 ring-white/10">
                {[10, 15, 20].map((d) => (
                  <button
                    key={d}
                    onClick={() => setBaseDuration(d)}
                    className={`rounded-full px-4 py-1.5 text-sm transition ${baseDuration === d ? "bg-white text-black" : "text-white/60"}`}
                  >
                    {d}s
                  </button>
                ))}
              </div>
            </div>

            <Toggle icon={<Music2 className="h-4 w-4" />} label="Música de fundo" on={music} set={setMusic} />
            <Toggle
              icon={<Mic className="h-4 w-4" />}
              label="Narração com IA"
              on={voiceOn}
              set={(v) => {
                setVoiceOn(v);
                if (v && !voice && voiceState !== "loading") void makeVoice(script.narration);
              }}
            />
            {voiceOn && (
              <div className="space-y-2 rounded-2xl bg-white/[.03] p-3 ring-1 ring-white/5">
                <textarea
                  rows={3}
                  value={script.narration}
                  onChange={(e) => setScript({ ...script, narration: e.target.value })}
                  className="input resize-none text-sm"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value)}
                    className="rounded-xl bg-white/5 px-3 py-2 text-sm ring-1 ring-white/10"
                  >
                    {[
                      ["Kore", "Feminina firme"],
                      ["Aoede", "Feminina leve"],
                      ["Leda", "Feminina jovem"],
                      ["Puck", "Masculina animada"],
                      ["Fenrir", "Masculina intensa"],
                      ["Orus", "Masculina grave"],
                    ].map(([v, l]) => (
                      <option key={v} value={v} className="bg-black">
                        {l}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => makeVoice(script.narration, voiceName)}
                    disabled={voiceState === "loading"}
                    className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm disabled:opacity-50"
                  >
                    {voiceState === "loading" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    Gerar voz
                  </button>
                  {voice && <audio src={voice.url} controls className="h-9 w-full max-w-[260px]" />}
                </div>
                {voiceState === "fail" && (
                  <p className="text-xs text-amber-200/80">Narração indisponível agora (limite grátis do Gemini). O vídeo sai só com música.</p>
                )}
              </div>
            )}
          </Section>

          {/* Prévia + gravação */}
          <Section title="Vídeo" icon={<Film className="h-4 w-4" />} delay={0.15}>
            <div className="relative mx-auto w-full max-w-[300px]">
              <div className="absolute -inset-6 -z-10 rounded-[48px] bg-[radial-gradient(circle,rgba(34,228,255,.25),transparent_70%)] blur-2xl" />
              <div className="overflow-hidden rounded-[32px] ring-1 ring-white/15 shadow-2xl">
                {result ? (
                  <video src={result.url} controls playsInline autoPlay loop className="aspect-[9/16] w-full bg-black" />
                ) : (
                  <canvas ref={canvasRef} width={W} height={H} className="aspect-[9/16] w-full bg-black" />
                )}
              </div>
              {recording && (
                <div className="absolute inset-x-4 bottom-4 rounded-2xl bg-black/70 p-3 backdrop-blur">
                  <div className="mb-2 flex justify-between text-xs text-white/80">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" /> Gravando
                    </span>
                    <span>{Math.round(progress * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-gradient-to-r from-neon-cyan to-neon-violet" style={{ width: `${progress * 100}%` }} />
                  </div>
                </div>
              )}
            </div>

            <p className="text-center text-xs text-white/40">
              {duration}s • 1080×1920 • {pickMimeLabel()}
              {recording && " • mantenha esta tela aberta"}
            </p>

            {result ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => share(result.blob, fileName(ext))}
                  className="btn-neon flex h-13 items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold"
                >
                  <Share2 className="h-5 w-5" /> Compartilhar
                </button>
                <button
                  onClick={() => download(result.url, fileName(ext))}
                  className="glass flex items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold"
                >
                  <Download className="h-5 w-5" /> Baixar
                </button>
                <button
                  onClick={() => {
                    URL.revokeObjectURL(result.url);
                    setResult(null);
                  }}
                  className="col-span-2 py-2 text-sm text-white/50 hover:text-white"
                >
                  Editar e gerar de novo
                </button>
              </div>
            ) : (
              <button
                onClick={record}
                disabled={recording || assets.images.length === 0 || voiceState === "loading"}
                className="btn-neon flex h-14 w-full items-center justify-center gap-2 rounded-2xl text-[17px] font-semibold transition active:scale-[.98] disabled:opacity-50"
              >
                {recording ? <Loader2 className="h-5 w-5 animate-spin" /> : <Film className="h-5 w-5" />}
                {recording
                  ? "Gravando vídeo..."
                  : voiceState === "loading"
                    ? "Aguardando narração..."
                    : assets.images.length === 0
                      ? "Escolha ao menos 1 foto"
                      : "Gerar vídeo"}
              </button>
            )}
          </Section>

          {covers && (
            <Section title="Capas" icon={<ImagePlus className="h-4 w-4" />} delay={0}>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { src: covers.story, blob: covers.storyBlob, name: fileName("png", "-capa-9x16"), label: "Reels / TikTok", cls: "aspect-[9/16]" },
                  { src: covers.square, blob: covers.squareBlob, name: fileName("png", "-capa-1x1"), label: "Feed 1:1", cls: "aspect-square" },
                ].map((c) => (
                  <div key={c.label} className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.src} alt={c.label} className={`w-full rounded-2xl object-cover ring-1 ring-white/10 ${c.cls}`} />
                    <button onClick={() => share(c.blob, c.name)} className="glass flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-sm">
                      <Download className="h-4 w-4" /> {c.label}
                    </button>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section
            title="Legenda do post"
            icon={<Copy className="h-4 w-4" />}
            delay={0.2}
            right={
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(captionText);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1800);
                }}
                className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Copiado" : "Copiar"}
              </button>
            }
          >
            <textarea
              rows={5}
              value={script.caption}
              onChange={(e) => setScript({ ...script, caption: e.target.value })}
              className="input resize-none text-sm"
            />
            <div className="flex flex-wrap gap-1.5">
              {script.hashtags.map((h) => (
                <span key={h} className="rounded-full bg-neon-cyan/10 px-2.5 py-1 text-xs text-neon-cyan">
                  #{h}
                </span>
              ))}
            </div>
          </Section>
        </div>
      )}

      <style jsx global>{`
        .input {
          width: 100%;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.04);
          padding: 12px 14px;
          outline: none;
          box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
          transition: box-shadow 0.2s;
        }
        .input:focus {
          box-shadow: inset 0 0 0 1px rgba(34, 228, 255, 0.55), 0 0 0 4px rgba(34, 228, 255, 0.08);
        }
      `}</style>
    </div>
  );
}

function pickMimeLabel() {
  if (typeof window === "undefined") return "";
  return pickMime().includes("mp4") ? "MP4" : "WebM";
}

function Section({
  title,
  icon,
  children,
  delay = 0,
  right,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  delay?: number;
  right?: React.ReactNode;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, delay, ease }}
      className="glass mt-4 space-y-4 rounded-[28px] p-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-neon-cyan/25 to-neon-violet/25 text-neon-cyan">{icon}</span>
          {title}
        </h2>
        {right}
      </div>
      {children}
    </motion.section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-white/45">{label}</span>
      {children}
    </label>
  );
}

function Toggle({ icon, label, on, set }: { icon: React.ReactNode; label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => set(!on)} className="flex w-full items-center justify-between">
      <span className="flex items-center gap-2 text-sm text-white/70">
        {icon} {label}
      </span>
      <span className={`relative h-7 w-12 rounded-full transition ${on ? "bg-gradient-to-r from-neon-cyan to-neon-violet" : "bg-white/15"}`}>
        <motion.span layout className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow ${on ? "right-0.5" : "left-0.5"}`} />
      </span>
    </button>
  );
}
