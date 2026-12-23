"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, getToken, inputCls, btnCls, cardCls } from "../../lib/api";

export default function TrackerPage() {
  const router = useRouter();
  const [patients, setPatients] = useState([]);
  const [entries, setEntries] = useState([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ patient_id: "", medicine_schedule: "", status: "Same", symptoms: "", severity: "mild" });

  async function load() {
    try {
      const [p, t] = await Promise.all([apiFetch("/api/patients"), apiFetch("/api/tracker")]);
      setPatients(p); setEntries(t);
      if (p.length && !form.patient_id) setForm((f) => ({ ...f, patient_id: String(p[0].id) }));
    } catch (e) { setError(e.message); }
  }
  useEffect(() => {
    if (!getToken()) { router.push("/login"); return; }
    load();
  }, []);

  async function submit(e) {
    e.preventDefault();
    setMsg(""); setError("");
    try {
      const res = await apiFetch("/api/tracker", {
        method: "POST",
        body: JSON.stringify({ ...form, patient_id: Number(form.patient_id) }),
      });
      setMsg(
        res.is_red_flag
          ? `🚨 Red-flag alert created. Webhook ${res.webhook_configured ? (res.webhook_sent ? "sent to n8n ✅" : "configured but delivery failed ❌") : "not configured (set N8N_WEBHOOK_URL)"}.`
          : "Tracker entry saved."
      );
      load();
    } catch (err) { setError(err.message); }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Patient Tracker</h1>
      <p className="text-sm text-slate-600">
        Track active patients after the visit: medicine schedule + daily status.
        Logging <b>Worse</b> or severe symptoms creates a red-flag alert on the dashboard
        and fires a JSON payload to your n8n webhook (WhatsApp reminder/alert via Evolution API).
      </p>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {msg && <p className="rounded-lg bg-teal-50 p-3 text-sm text-teal-800">{msg}</p>}

      <section className={cardCls}>
        <h2 className="font-semibold">Log Patient Status</h2>
        {patients.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No patients yet — add a patient from the Dashboard first.</p>
        ) : (
          <form onSubmit={submit} className="mt-3 space-y-3">
            <select className={inputCls} value={form.patient_id} onChange={(e) => setForm({ ...form, patient_id: e.target.value })} required>
              {patients.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}
            </select>
            <textarea className={inputCls} placeholder="Medicine schedule (e.g. Morning: Tab A after food · Night: Tab B)" value={form.medicine_schedule} onChange={(e) => setForm({ ...form, medicine_schedule: e.target.value })} />
            <div className="flex flex-wrap gap-2">
              {["Better", "Same", "Worse"].map((s) => (
                <button type="button" key={s} onClick={() => setForm({ ...form, status: s })}
                  className={`rounded-full px-5 py-2 text-sm font-semibold ring-1 ${
                    form.status === s
                      ? s === "Worse" ? "bg-red-600 text-white ring-red-600" : s === "Better" ? "bg-green-600 text-white ring-green-600" : "bg-amber-500 text-white ring-amber-500"
                      : "bg-white text-slate-700 ring-slate-300"
                  }`}>
                  {s === "Better" ? "😊 Better" : s === "Same" ? "😐 Same" : "😟 Worse"}
                </button>
              ))}
              <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>
                <option value="mild">Severity: Mild</option>
                <option value="moderate">Severity: Moderate</option>
                <option value="severe">Severity: Severe</option>
              </select>
            </div>
            <textarea className={inputCls} placeholder="Today's symptoms (e.g. fever 101°F, cough kam hai / saans me takleef)" value={form.symptoms} onChange={(e) => setForm({ ...form, symptoms: e.target.value })} />
            <button className={btnCls}>Save Tracker Entry</button>
          </form>
        )}
      </section>

      <section className={cardCls}>
        <h2 className="font-semibold">Recent Tracker Entries ({entries.length})</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {entries.map((t) => (
            <li key={t.id} className={`rounded-xl p-3 ring-1 ${t.is_red_flag ? "bg-red-50 ring-red-400" : "bg-slate-50 ring-slate-200"}`}>
              <b>{t.patient_name}</b> ({t.patient_phone}) —{" "}
              <span className={t.status === "Worse" ? "font-bold text-red-700" : t.status === "Better" ? "font-bold text-green-700" : "font-bold text-amber-700"}>{t.status}</span>
              {" "}· severity {t.severity} · {new Date(t.created_at).toLocaleString()}
              {t.is_red_flag && <span className="ml-2 rounded bg-red-600 px-2 py-0.5 text-xs font-bold text-white">🚨 RED FLAG</span>}
              {t.medicine_schedule && <div className="mt-1">💊 {t.medicine_schedule}</div>}
              {t.symptoms && <div className="mt-1">{t.symptoms}</div>}
            </li>
          ))}
          {entries.length === 0 && <li className="text-slate-500">No tracker entries yet.</li>}
        </ul>
      </section>
    </div>
  );
}
