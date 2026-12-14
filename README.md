# neoVideo.AI

Cole o link de um produto (Mercado Livre, Shopee, Amazon, Magalu ou qualquer loja) e receba um **vídeo vertical de venda de 10 a 20 segundos**, com roteiro feito por IA, narração, música, capas e legenda prontas para Reels, TikTok e Shorts.

## O que ele faz

- **Lê o produto**: nome, preço, preço antigo, descrição e fotos (JSON-LD, Open Graph, API do Mercado Livre, API da Shopee e, se precisar, o Gemini lê a página).
- **Roteiro com IA** (Google Gemini, plano grátis): abertura, benefícios, preço, chamada final, narração, legenda e hashtags. Tudo editável.
- **Narração com IA** (Gemini TTS, plano grátis) com 6 vozes em português.
- **Vídeo 1080×1920** gerado no próprio celular (Canvas + MediaRecorder): fotos com zoom, textos animados, luzes neon, selo de oferta, preço em destaque e música sintetizada sem direitos autorais.
- **Capas** 9:16 e 1:1 em PNG.
- **App instalável (PWA)**: botão "Instalar app" no Android e instruções para o iPhone. Também aceita links compartilhados direto da loja para o app (Android).
- **Login de usuário único**, com usuário e senha guardados nas variáveis de ambiente.

## Variáveis de ambiente (Vercel → Settings → Environment Variables)

| Nome | Obrigatória | Exemplo |
| --- | --- | --- |
| `APP_USERNAME` | sim | `seuusuario` |
| `APP_PASSWORD` | sim | uma senha forte |
| `AUTH_SECRET` | recomendada | texto aleatório longo (assina o cookie de sessão) |
| `GEMINI_API_KEY` | sim, para a IA | chave do aistudio.google.com |
| `GEMINI_MODEL` | não | `gemini-2.5-flash` (troca o modelo de texto) |
| `GEMINI_TTS_MODEL` | não | `gemini-2.5-flash-preview-tts` |

## Rodar no computador

```bash
npm install
cp .env.example .env.local   # preencha os valores
npm run dev
```

## Tecnologias

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Motion, Lucide, Cheerio, Google Gemini API.

## Limitações conhecidas

- A **Shopee** bloqueia leituras automáticas com frequência. Quando falhar, use "preencher manualmente" e envie as fotos.
- O vídeo é gravado em tempo real: mantenha a tela aberta durante os segundos da gravação.
- No iPhone o vídeo sai em MP4. Em alguns Androids pode sair em WebM; Instagram e TikTok aceitam os dois.
