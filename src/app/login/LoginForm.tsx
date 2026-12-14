"use client";
import { useState } from "react";

export function LoginForm({ next }: { next: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-5 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, next }) });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) setError(body.error || "Couldn't sign in.");
          else window.location.assign(body.next || "/dashboard");
        } catch {
          setError("Couldn't reach the app. Check the connection.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="label" htmlFor="password">Password</label>
      <input id="password" type="password" autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required />
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
