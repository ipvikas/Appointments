"use client";

import { Activity, ArrowRight, ShieldCheck } from "lucide-react";
import { FormEvent, useState } from "react";
import { z } from "zod";

const errorSchema = z.object({ error: z.string() });

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");
    setLoading(true);
    try {
      const next = new URLSearchParams(window.location.search).get("next") ?? "/";
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const parsed = errorSchema.safeParse(payload);
        setError(parsed.success ? parsed.data.error : "Could not send a sign-in link.");
        return;
      }
      setMessage("If an account exists for this address, check your inbox for a secure sign-in link.");
    } catch {
      setError("Could not send a sign-in link. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-panel">
        <div className="login-brand"><span><Activity size={21} /></span><strong>Manas Hospital</strong></div>
        <div className="login-content">
          <div className="login-kicker"><ShieldCheck size={14} /> PRIVATE PRACTICE PORTAL</div>
          <h1>Care starts<br />with a hello.</h1>
          <p>Sign in securely with a one-time email link to access your Manas Hospital account.</p>
          <form onSubmit={sendLink}>
            <label htmlFor="login-email">Email address</label>
            <input id="login-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
            <button type="submit" disabled={loading}>{loading ? "Sending your link…" : "Continue with email"} <ArrowRight size={16} /></button>
          </form>
          {message && <p className="login-message" role="status">{message}</p>}
          {error && <p className="login-error" role="alert">{error}</p>}
          <div className="login-footnote"><ShieldCheck size={14} /> Your sign-in link is private and expires after use.</div>
        </div>
        <div className="login-footer">© 2026 Manas Hospital <span>Care, made clear.</span></div>
      </section>
      <aside className="login-art" aria-hidden="true">
        <div className="login-orbit orbit-a" /><div className="login-orbit orbit-b" />
        <div className="login-quote"><span className="quote-mark">“</span><p>A little more time for people.<br />A little less time on paperwork.</p><span>Manas Hospital PROMISE</span></div>
        <div className="login-art-note"><Activity size={17} /> Thoughtful care, made simple.</div>
      </aside>
    </main>
  );
}
