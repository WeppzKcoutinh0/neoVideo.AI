"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Download, Share, SquarePlus, X } from "lucide-react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

export function InstallButton({ compact = false }: { compact?: boolean }) {
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do navegador ao abrir
    setInstalled(standalone);
    setIsIOS(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BIPEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const onClick = async () => {
    if (deferred) {
      await deferred.prompt();
      const r = await deferred.userChoice;
      if (r.outcome === "accepted") setInstalled(true);
      setDeferred(null);
    } else {
      setShowHelp(true);
    }
  };

  return (
    <>
      <button
        onClick={onClick}
        className="glass inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-white/90 transition active:scale-95 hover:bg-white/10"
      >
        <Download className="h-4 w-4 text-neon-cyan" />
        {compact ? "Instalar" : "Instalar app"}
      </button>

      <AnimatePresence>
        {showHelp && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowHelp(false)}
          >
            <motion.div
              className="glass beam w-full max-w-sm rounded-3xl p-6"
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-lg font-semibold">Instalar no celular</h3>
                <button onClick={() => setShowHelp(false)} className="rounded-full p-1 text-white/60 hover:text-white">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {isIOS ? (
                <ol className="space-y-3 text-sm text-white/80">
                  <li className="flex items-center gap-3">
                    <Share className="h-5 w-5 shrink-0 text-neon-cyan" /> Toque em <b>Compartilhar</b> no Safari
                  </li>
                  <li className="flex items-center gap-3">
                    <SquarePlus className="h-5 w-5 shrink-0 text-neon-cyan" /> Escolha <b>Adicionar à Tela de Início</b>
                  </li>
                  <li className="flex items-center gap-3">
                    <Download className="h-5 w-5 shrink-0 text-neon-cyan" /> Toque em <b>Adicionar</b>. Pronto!
                  </li>
                </ol>
              ) : (
                <ol className="space-y-3 text-sm text-white/80">
                  <li>1. Abra este site no <b>Chrome</b>.</li>
                  <li>2. Toque no menu <b>⋮</b> (canto superior direito).</li>
                  <li>3. Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>
                </ol>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
