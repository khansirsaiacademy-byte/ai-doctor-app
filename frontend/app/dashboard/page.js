"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, getToken, inputCls, btnCls, cardCls } from "../../lib/api";

export default function DashboardPage() {
  const router = useRouter();
  const [doctors, setDoctors] = useState([]);
  const [patients, setPatients] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [redFlags, setRedFlags] = useState([]);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [patientForm, setPatientForm] = useState({ name: "", phone: "", age: "", gender: "", address: "", medical_history: "" });
  const [visitForm, setVisitForm] = useState({ date: "", symptoms: "", diagnosis_notes: "", lab_notes: "" });
  const [rxForm, setRxForm] = useState({ medicines: "", instructions: "" });
  const [printRx, setPrintRx] = useState(null);

  async function load() {
    try {
      const [d, p, a, r] = await Promise.all([
        apiFetch("/api/doctors"), apiFetch("/api/patients"),
        apiFetch("/api/appointments"), apiFetch("/api/tracker/red-flags"),
      ]);
      setDoctors(d); setPatients(p); setAppointments(a); setRedFlags(r);
    } catch (e) { setError(e.message); }
  }
  useEffect(() => {
    if (!getToken()) { router.push("/login"); return; }
    load();
  }, []);

  async function addPatient(e) {
    e.preventDefault();
    try {
      await apiFetch("/api/patients", { method: "POST", body: JSON.stringify({ ...patientForm, age: patientForm.age ? Number(patientForm.age) : null }) });
      setPatientForm({ name: "", phone: "", age: "", gender: "", address: "", medical_history: "" });
      setMsg("Patient added."); load();
    } catch (err) { setError(err.message); }
  }
  async function openPatient(id) {
    try { setSelected(await apiFetch(`/api/patients/${id}`)); } catch (e) { setError(e.message); }
  }
  async function addVisit(e) {
    e.preventDefault();
    try {
      await apiFetch("/api/visits", { method: "POST", body: JSON.stringify({ ...visitForm, patient_id: selected.id }) });
      setVisitForm({ date: "", symptoms: "", diagnosis_notes: "", lab_notes: "" });
      openPatient(selected.id);
    } catch (err) { setError(err.message); }
  }
  async function addRx(e) {
    e.preventDefault();
    try {
      await apiFetch("/api/prescriptions", { method: "POST", body: JSON.stringify({ ...rxForm, patient_id: selected.id }) });
      setRxForm({ medicines: "", instructions: "" });
      openPatient(selected.id);
    } catch (err) { setError(err.message); }
  }
  async function setApptStatus(id, status) {
    try {
      await apiFetch(`/api/appointments/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
      load();
    } catch (e) { setError(e.message); }
  }

  const doctor = doctors[0];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Doctor &amp; Clinic Dashboard</h1>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {msg && <p className="rounded-lg bg-teal-50 p-3 text-sm text-teal-700">{msg}</p>}

      {redFlags.length > 0 && (
        <section className="rounded-2xl bg-red-50 p-5 ring-2 ring-red-400">
          <h2 className="font-bold text-red-700">🚨 Red-Flag Alerts ({redFlags.length})</h2>
          <ul className="mt-2 space-y-1 text-sm text-red-800">
            {redFlags.slice(0, 10).map((r) => (
              <li key={r.id}>
                <b>{r.patient_name}</b> ({r.patient_phone}) — {r.status}, severity {r.severity}: {r.symptoms}
                {" "}<span className="text-xs">[{new Date(r.created_at).toLocaleString()} · webhook {r.webhook_sent ? "sent" : "not sent"}]</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {doctor && (
        <section className={cardCls}>
          <h2 className="text-lg font-semibold">{doctor.name} · {doctor.specialization}</h2>
          <p className="text-sm text-slate-500">{doctor.qualification} · {doctor.clinic_name} {doctor.phone && `· ${doctor.phone}`}</p>
          <p className="mt-2 text-sm font-medium">OPD Slots:</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {doctor.opd_slots.map((s) => <span key={s} className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700 ring-1 ring-teal-200">{s}</span>)}
          </div>
        </section>
      )}

      <section className={cardCls}>
        <h2 className="font-semibold">Appointments ({appointments.length})</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b text-slate-500"><th className="py-2 pr-3">Patient</th><th className="pr-3">Phone</th><th className="pr-3">Date</th><th className="pr-3">Slot</th><th className="pr-3">Reason</th><th className="pr-3">Source</th><th>Status</th></tr></thead>
            <tbody>
              {appointments.map((a) => (
                <tr key={a.id} className="border-b last:border-0">
                  <td className="py-2 pr-3 font-medium">{a.patient_name}</td><td className="pr-3">{a.phone}</td>
                  <td className="pr-3">{a.date}</td><td className="pr-3">{a.time_slot}</td>
                  <td className="pr-3">{a.reason}</td><td className="pr-3">{a.source}</td>
                  <td>
                    <select className="rounded border border-slate-300 px-2 py-1 text-xs" value={a.status} onChange={(e) => setApptStatus(a.id, e.target.value)}>
                      {["booked", "confirmed", "completed", "cancelled"].map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
              {appointments.length === 0 && <tr><td colSpan={7} className="py-3 text-slate-500">No appointments yet. Bookings from /consult appear here.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={cardCls}>
          <h2 className="font-semibold">Add Patient (EMR)</h2>
          <form onSubmit={addPatient} className="mt-3 space-y-2">
            <input className={inputCls} placeholder="Full name *" required value={patientForm.name} onChange={(e) => setPatientForm({ ...patientForm, name: e.target.value })} />
            <div className="grid grid-cols-3 gap-2">
              <input className={inputCls} placeholder="Phone" value={patientForm.phone} onChange={(e) => setPatientForm({ ...patientForm, phone: e.target.value })} />
              <input className={inputCls} placeholder="Age" type="number" value={patientForm.age} onChange={(e) => setPatientForm({ ...patientForm, age: e.target.value })} />
              <select className={inputCls} value={patientForm.gender} onChange={(e) => setPatientForm({ ...patientForm, gender: e.target.value })}>
                <option value="">Gender</option><option>Male</option><option>Female</option><option>Other</option>
              </select>
            </div>
            <input className={inputCls} placeholder="Address" value={patientForm.address} onChange={(e) => setPatientForm({ ...patientForm, address: e.target.value })} />
            <textarea className={inputCls} placeholder="Medical history (diabetes, BP, allergies…)" value={patientForm.medical_history} onChange={(e) => setPatientForm({ ...patientForm, medical_history: e.target.value })} />
            <button className={btnCls}>Add Patient</button>
          </form>
          <h3 className="mt-5 font-semibold">Patients ({patients.length})</h3>
          <ul className="mt-2 divide-y text-sm">
            {patients.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-2">
                <span><b>{p.name}</b> · {p.phone} {p.age ? `· ${p.age}y` : ""} {p.gender}</span>
                <button className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-medium hover:bg-slate-200" onClick={() => openPatient(p.id)}>Open EMR</button>
              </li>
            ))}
          </ul>
        </section>

        <section className={cardCls}>
          {!selected ? <p className="text-sm text-slate-500">Select a patient to view visit history, prescriptions and lab notes.</p> : (
            <div>
              <h2 className="font-semibold">{selected.name} — EMR</h2>
              <p className="text-sm text-slate-500">{selected.phone} · {selected.age || "-"}y · {selected.gender} · {selected.address}</p>
              <p className="mt-1 text-sm"><b>History:</b> {selected.medical_history || "—"}</p>

              <h3 className="mt-4 font-semibold">Visit History &amp; Lab Notes</h3>
              <ul className="mt-1 space-y-2 text-sm">
                {selected.visits.map((v) => (
                  <li key={v.id} className="rounded-lg bg-slate-50 p-3">
                    <b>{v.date || new Date(v.created_at).toLocaleDateString()}</b> — {v.symptoms}
                    {v.diagnosis_notes && <div>Diagnosis notes: {v.diagnosis_notes}</div>}
                    {v.lab_notes && <div>Lab notes: {v.lab_notes}</div>}
                  </li>
                ))}
                {selected.visits.length === 0 && <li className="text-slate-500">No visits yet.</li>}
              </ul>
              <form onSubmit={addVisit} className="mt-3 space-y-2">
                <input className={inputCls} type="date" value={visitForm.date} onChange={(e) => setVisitForm({ ...visitForm, date: e.target.value })} />
                <textarea className={inputCls} placeholder="Symptoms" value={visitForm.symptoms} onChange={(e) => setVisitForm({ ...visitForm, symptoms: e.target.value })} />
                <textarea className={inputCls} placeholder="Diagnosis notes" value={visitForm.diagnosis_notes} onChange={(e) => setVisitForm({ ...visitForm, diagnosis_notes: e.target.value })} />
                <textarea className={inputCls} placeholder="Lab notes / reports" value={visitForm.lab_notes} onChange={(e) => setVisitForm({ ...visitForm, lab_notes: e.target.value })} />
                <button className={btnCls}>Add Visit</button>
              </form>

              <h3 className="mt-5 font-semibold">Prescriptions</h3>
              <ul className="mt-1 space-y-2 text-sm">
                {selected.prescriptions.map((rx) => (
                  <li key={rx.id} className="flex items-start justify-between rounded-lg bg-slate-50 p-3">
                    <span className="whitespace-pre-wrap">{rx.medicines}{rx.instructions ? `\n${rx.instructions}` : ""}</span>
                    <button className="ml-2 shrink-0 rounded-lg bg-slate-200 px-3 py-1 text-xs font-medium" onClick={() => { setPrintRx(rx); setTimeout(() => window.print(), 100); }}>🖨 Print / PDF</button>
                  </li>
                ))}
                {selected.prescriptions.length === 0 && <li className="text-slate-500">No prescriptions yet.</li>}
              </ul>
              <form onSubmit={addRx} className="mt-3 space-y-2">
                <textarea className={inputCls} placeholder={"Medicines (one per line, e.g. Tab Paracetamol 500mg — 1-0-1 x 3 days)"} required value={rxForm.medicines} onChange={(e) => setRxForm({ ...rxForm, medicines: e.target.value })} />
                <textarea className={inputCls} placeholder="Instructions / advice" value={rxForm.instructions} onChange={(e) => setRxForm({ ...rxForm, instructions: e.target.value })} />
                <button className={btnCls}>Add Prescription</button>
              </form>
            </div>
          )}
        </section>
      </div>

      {printRx && selected && (
        <section className="print-area rounded-2xl bg-white p-8 ring-1 ring-slate-300">
          <h2 className="text-xl font-bold">{doctor?.clinic_name || "AI Doctor Clinic"}</h2>
          <p className="text-sm">{doctor?.name} · {doctor?.qualification} · {doctor?.specialization}</p>
          <hr className="my-4" />
          <p className="text-sm"><b>Patient:</b> {selected.name} · {selected.age || "-"}y · {selected.gender} · {selected.phone}</p>
          <p className="text-sm"><b>Date:</b> {new Date(printRx.created_at).toLocaleDateString()}</p>
          <h3 className="mt-4 font-bold">℞ Prescription</h3>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-sm">{printRx.medicines}</pre>
          {printRx.instructions && <><h3 className="mt-4 font-bold">Instructions</h3><p className="whitespace-pre-wrap text-sm">{printRx.instructions}</p></>}
          <p className="mt-10 text-sm">Doctor signature: ______________________</p>
        </section>
      )}
    </div>
  );
}
