"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, inputCls, btnCls, cardCls } from "../../lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      localStorage.setItem("admin_token", data.access_token);
      router.push("/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <form onSubmit={submit} className={cardCls}>
        <h1 className="text-xl font-bold">Doctor / Admin Login</h1>
        <p className="mt-1 text-sm text-slate-500">
          Use the ADMIN_EMAIL / ADMIN_PASSWORD set in Coolify environment variables.
        </p>
        {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <label className="mt-4 block text-sm font-medium">Email</label>
        <input className={inputCls} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="mt-3 block text-sm font-medium">Password</label>
        <input className={inputCls} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className={`${btnCls} mt-5 w-full`} disabled={busy}>
          {busy ? "Logging in…" : "Login"}
        </button>
      </form>
    </div>
  );
}
