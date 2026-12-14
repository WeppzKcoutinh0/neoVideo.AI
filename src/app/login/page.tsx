"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, Eye, EyeOff, Loader2, Lock, User } from "lucide-react";
import { Logo } from "@/components/Logo";
import { InstallButton } from "@/components/InstallButton";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (res.ok) {
      window.location.href = "/";
      return;
    }
    const j = await res.json().catch(() => ({}));
    setError(j.error ?? "Não foi possível entrar");
    setLoading(false);
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-5 py-10">
      <motion.div
        initial={{ opacity: 0, y: 24, filter: "blur(8px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-sm"
      >
        <div className="mb-10 flex flex-col items-center text-center">
          <motion.div
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
          >
            <Logo size={64} />
          </motion.div>
          <h1 className="mt-8 text-[34px] font-semibold leading-tight tracking-tight">
            Bem-vindo de <span className="text-gradient">volta</span>
          </h1>
          <p className="mt-2 text-[15px] text-white/55">Link do produto entra, vídeo de venda sai.</p>
        </div>

        <form onSubmit={onSubmit} className="glass beam space-y-3 rounded-[28px] p-5">
          <label className="flex items-center gap-3 rounded-2xl bg-white/[.04] px-4 py-3.5 ring-1 ring-white/10 focus-within:ring-neon-cyan/60 transition">
            <User className="h-5 w-5 text-white/40" />
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Usuário"
              autoComplete="username"
              autoCapitalize="none"
              className="w-full bg-transparent outline-none placeholder:text-white/35"
              required
            />
          </label>
          <label className="flex items-center gap-3 rounded-2xl bg-white/[.04] px-4 py-3.5 ring-1 ring-white/10 focus-within:ring-neon-cyan/60 transition">
            <Lock className="h-5 w-5 text-white/40" />
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Senha"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              className="w-full bg-transparent outline-none placeholder:text-white/35"
              required
            />
            <button type="button" onClick={() => setShow((s) => !s)} className="text-white/40 hover:text-white/80">
              {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </label>

          {error && (
            <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="px-1 text-sm text-rose-300">
              {error}
            </motion.p>
          )}

          <button
            disabled={loading}
            className="btn-neon mt-2 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-semibold text-white transition active:scale-[.98] disabled:opacity-70"
          >
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <>Entrar <ArrowRight className="h-5 w-5" /></>}
          </button>
        </form>

        <div className="mt-8 flex justify-center">
          <InstallButton />
        </div>
      </motion.div>
    </main>
  );
}
