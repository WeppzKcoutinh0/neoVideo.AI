// Cliente mínimo da API do Google Gemini (plano gratuito do Google AI Studio).
// Tenta vários modelos em ordem, porque os nomes mudam com o tempo.

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export function hasGemini() {
  return Boolean(process.env.GEMINI_API_KEY);
}

function textModels(): string[] {
  const list = [
    process.env.GEMINI_MODEL,
    "gemini-flash-latest",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash",
  ].filter(Boolean) as string[];
  return [...new Set(list)];
}

type Part = { text?: string; inlineData?: { mimeType: string; data: string } };

async function call(model: string, body: unknown) {
  const res = await fetch(`${BASE}/${model}:generateContent`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": process.env.GEMINI_API_KEY ?? "",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Gemini ${model} ${res.status}: ${t.slice(0, 300)}`);
  }
  const json = (await res.json()) as {
    candidates?: { content?: { parts?: Part[] } }[];
  };
  return json.candidates?.[0]?.content?.parts ?? [];
}

/** Gera JSON a partir de um prompt. Retorna null se não houver chave ou tudo falhar. */
export async function geminiJSON<T>(prompt: string): Promise<T | null> {
  if (!hasGemini()) return null;
  let lastErr: unknown;
  for (const model of textModels()) {
    try {
      const parts = await call(model, {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.9,
          responseMimeType: "application/json",
        },
      });
      const text = parts.map((p) => p.text ?? "").join("");
      const clean = text.replace(/^```(json)?/i, "").replace(/```$/, "").trim();
      return JSON.parse(clean) as T;
    } catch (e) {
      lastErr = e;
    }
  }
  console.error("Gemini falhou em todos os modelos:", lastErr);
  return null;
}

/** Narração em português com o TTS do Gemini. Retorna WAV (base64) ou null. */
export async function geminiSpeech(text: string, voice = "Kore"): Promise<string | null> {
  if (!hasGemini()) return null;
  const models = [
    process.env.GEMINI_TTS_MODEL,
    "gemini-2.5-flash-preview-tts",
    "gemini-2.5-flash-tts",
  ].filter(Boolean) as string[];
  for (const model of [...new Set(models)]) {
    try {
      const parts = await call(model, {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `Fale em português do Brasil, com energia de anúncio animado, ritmo rápido e confiante: ${text}`,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      });
      const audio = parts.find((p) => p.inlineData?.data)?.inlineData;
      if (!audio) continue;
      const rate = Number(/rate=(\d+)/.exec(audio.mimeType)?.[1] ?? 24000);
      if (/wav/i.test(audio.mimeType)) return audio.data;
      return pcmToWavBase64(audio.data, rate);
    } catch (e) {
      console.error("TTS falhou:", e);
    }
  }
  return null;
}

function pcmToWavBase64(pcmB64: string, sampleRate: number): string {
  const pcm = Buffer.from(pcmB64, "base64");
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]).toString("base64");
}
