import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { NeonBackground } from "@/components/NeonBackground";
import "./globals.css";

export const metadata: Metadata = {
  title: "neoVideo.AI — vídeos de venda com IA",
  description: "Cole o link do produto e receba um vídeo de venda pronto para Reels, TikTok e Shorts.",
  applicationName: "neoVideo.AI",
  appleWebApp: { capable: true, title: "neoVideo", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#030409",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh antialiased">
        <NeonBackground />
        {children}
        <Script id="sw" strategy="afterInteractive">
          {`if ('serviceWorker' in navigator) { window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function(){}); }); }`}
        </Script>
      </body>
    </html>
  );
}
