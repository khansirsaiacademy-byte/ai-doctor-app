import Link from "next/link";

export default function Home() {
  const cards = [
    {
      href: "/consult",
      title: "🤖 3D AI Doctor Consult (Free)",
      text: "Talk to the 3D AI doctor avatar in Hindi/Hinglish or English. Initial symptom triage only, then book a real doctor.",
    },
    {
      href: "/dashboard",
      title: "👨‍⚕️ Doctor Dashboard",
      text: "OPD slots, appointment calendar, patient EMR, visit history, printable prescriptions and lab notes. Login required.",
    },
    {
      href: "/tracker",
      title: "📋 Patient Tracker",
      text: "Post-visit medicine schedule and Better / Same / Worse status. 'Worse' triggers a red-flag alert + n8n/WhatsApp webhook.",
    },
  ];
  return (
    <div>
      <div className="flex items-center gap-4"><img src="/logo.png" alt="Khan Sir's AI Academy" className="h-20 w-20 rounded-full ring-2 ring-amber-300" /><div><p className="font-semibold text-teal-700">Khan Sir's AI Academy</p><h1 className="text-3xl font-bold text-slate-900">AI Doctor Management &amp; Consultation</h1></div></div>
      <p className="mt-2 max-w-2xl text-slate-600">
        Self-hosted clinic system: doctor dashboard, patient tracking with red-flag alerts,
        and a 3D AI doctor avatar for free initial triage (Hindi/Hinglish + English).
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:ring-teal-400">
            <h2 className="font-semibold text-teal-700">{c.title}</h2>
            <p className="mt-2 text-sm text-slate-600">{c.text}</p>
          </Link>
        ))}
      </div>
      <p className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200">
        ⚠️ Medical disclaimer: The AI assistant provides only initial symptom triage and general
        guidance. It is not a substitute for a real doctor, does not give a confirmed diagnosis,
        and does not prescribe restricted medicines.
      </p>
    </div>
  );
}
