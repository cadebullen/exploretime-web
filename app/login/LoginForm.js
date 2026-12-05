"use client";

import { useState } from "react";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { btnPrimary, btnQuiet, input, label } from "@/lib/ui";

const LABELS = {
  google: "Google",
  apple: "Apple",
  github: "GitHub",
  azure: "Microsoft",
  facebook: "Facebook",
  discord: "Discord",
  twitter: "X",
  linkedin_oidc: "LinkedIn",
  spotify: "Spotify",
};

export default function LoginForm({ providers, next, initialError }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(null); // provider id or "email"
  const [error, setError] = useState(initialError);
  const [sentTo, setSentTo] = useState(null);

  const callbackUrl = () =>
    `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;

  async function withProvider(provider) {
    setError(null);
    setBusy(provider);
    const { error } = await getSupabaseBrowser().auth.signInWithOAuth({
      provider,
      options: { redirectTo: callbackUrl() },
    });
    // On success the browser is already leaving for the provider.
    if (error) {
      setError(error.message);
      setBusy(null);
    }
  }

  async function withEmail(e) {
    e.preventDefault();
    setError(null);
    setBusy("email");
    const { error } = await getSupabaseBrowser().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: callbackUrl() },
    });
    setBusy(null);
    if (error) setError(error.message);
    else setSentTo(email.trim());
  }

  if (sentTo) {
    return (
      <div className="mt-6 rounded-md border border-line bg-paper p-5" role="status">
        <p className="font-semibold">Check your email</p>
        <p className="mt-1 text-sm text-ink-muted">
          We sent a sign-in link to <strong className="text-ink">{sentTo}</strong>. Open it
          in this browser to finish signing in.
        </p>
        <button
          type="button"
          onClick={() => setSentTo(null)}
          className="mt-4 text-sm font-semibold text-link hover:underline"
        >
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <div className="mt-6">
      {error && (
        <p className="mb-4 rounded-md border border-danger/40 bg-surface px-4 py-3 text-sm text-danger" role="alert">
          {error}
        </p>
      )}

      <div className="space-y-3">
        {providers.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => withProvider(p)}
            disabled={busy !== null}
            className={`${btnQuiet} w-full`}
          >
            {busy === p ? "Redirecting…" : `Continue with ${LABELS[p] ?? p}`}
          </button>
        ))}
      </div>

      <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-ink-muted">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={withEmail} className="space-y-3">
        <label htmlFor="email" className={`${label} block`}>
          Email
        </label>
        <input
          id="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className={input}
        />
        <button
          type="submit"
          disabled={busy !== null}
          className={`${btnPrimary} w-full`}
        >
          {busy === "email" ? "Sending…" : "Email me a sign-in link"}
        </button>
      </form>
    </div>
  );
}
