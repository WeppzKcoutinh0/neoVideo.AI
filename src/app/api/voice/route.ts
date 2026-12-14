import { geminiSpeech } from "@/lib/gemini";

export const maxDuration = 60;

const VOICES = new Set(["Kore", "Puck", "Aoede", "Charon", "Fenrir", "Leda", "Orus", "Zephyr"]);

export async function POST(request: Request) {
  const { text, voice } = (await request.json().catch(() => ({}))) as { text?: string; voice?: string };
  if (!text) return Response.json({ error: "Texto ausente" }, { status: 400 });
  const wav = await geminiSpeech(text.slice(0, 600), VOICES.has(voice ?? "") ? voice : "Kore");
  if (!wav) {
    return Response.json(
      { error: "Narração por IA indisponível agora. O vídeo será feito só com música." },
      { status: 503 },
    );
  }
  return Response.json({ audio: `data:audio/wav;base64,${wav}` });
}
