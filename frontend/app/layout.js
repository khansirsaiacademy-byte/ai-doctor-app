import "./globals.css";
import Nav from "../components/Nav";

export const metadata = {
  title: "AI Doctor Clinic — Management, Tracker & 3D AI Consult",
  description: "Doctor dashboard, patient EMR/tracker and 3D AI doctor avatar triage consultation.",
};

// Import map for TalkingHead (met4citizen) + three.js, loaded client-side only.
// Must be present before the dynamic module import on /consult.
const importMap = {
  imports: {
    three: "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/",
    talkinghead:
      "https://cdn.jsdelivr.net/gh/met4citizen/TalkingHead@1.8/modules/talkinghead.mjs",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <script
          type="importmap"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(importMap) }}
        />
      </head>
      <body>
        <Nav />
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
        <footer className="no-print mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-500">
          AI triage only — not a substitute for a real doctor. In an emergency, visit the
          nearest hospital or call your local emergency number.
        </footer>
      </body>
    </html>
  );
}
