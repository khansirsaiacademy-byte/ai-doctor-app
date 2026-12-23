"use client";
import { useEffect, useRef, useState } from "react";
import { apiFetch, inputCls, btnCls, cardCls } from "../../lib/api";

function base64ToArrayBuffer(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export default function ConsultPage() {
  const avatarRef = useRef(null);
  const canvasRef = useRef(null);
  const headRef = useRef(null);
  const speakingRef = useRef(false);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const [config, setConfig] = useState(null);
  const [avatarState, setAvatarState] = useState("loading"); // loading|ready|placeholder|error
  const [avatarError, setAvatarError] = useState("");
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Namaste! Main AI Doctor assistant hoon. Aap apni takleef Hindi, Hinglish ya English me bata sakte hain — mic dabakar boliye ya type kijiye. Main sirf initial triage karunga, pakka diagnosis ya dawa nahi dunga." },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const [doctors, setDoctors] = useState([]);
  const [booking, setBooking] = useState({ patient_name: "", phone: "", date: "", time_slot: "", reason: "" });
  const [bookingMsg, setBookingMsg] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [cfg, docs] = await Promise.all([apiFetch("/api/config"), apiFetch("/api/doctors")]);
        setConfig(cfg);
        setDoctors(docs);
        if (docs[0]?.opd_slots?.length) setBooking((b) => ({ ...b, time_slot: docs[0].opd_slots[0] }));
        if (!cfg.avatar_url) { setAvatarState("placeholder"); return; }
        await initAvatar(cfg.avatar_url);
      } catch (e) {
        setError(e.message);
        setAvatarState("error");
        setAvatarError(e.message);
      }
    })();
    return () => { try { headRef.current?.stopSpeaking?.(); } catch {} };
  }, []);

  async function initAvatar(avatarUrl) {
    try {
      // Loaded from CDN via the import map in app/layout.js (TalkingHead 1.8 + three).
      const mod = await import(/* webpackIgnore: true */ "talkinghead");
      const TalkingHead = mod.TalkingHead || mod.default;
      const head = new TalkingHead(canvasRef.current, {
        lipsyncModules: ["en"],
        cameraView: "upper",
      });
      headRef.current = head;
      let url = avatarUrl;
      if (!url.includes("morphTargets")) {
        url += (url.includes("?") ? "&" : "?") + "morphTargets=ARKit,Oculus Visemes";
      }
      await head.showAvatar({ url, body: "M", avatarMood: "neutral", lipsyncLang: "en" });
      setAvatarState("ready");
    } catch (e) {
      // Avatar without blend shapes (e.g. Avaturn free export): custom viewer
      // with idle sway + head movement while speaking.
      console.warn("TalkingHead unavailable, using fallback viewer", e);
      try { await initFallbackViewer(avatarUrl); }
      catch (e2) { setAvatarState("error"); setAvatarError(String(e2?.message || e2)); }
    }
  }

  async function initFallbackViewer(avatarUrl) {
    const THREE = await import(/* webpackIgnore: true */ "three");
    const { GLTFLoader } = await import(/* webpackIgnore: true */ "three/addons/loaders/GLTFLoader.js");
    const el = canvasRef.current;
    el.innerHTML = ""; // remove TalkingHead's blank canvas (not React-managed)
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth || 600, el.clientHeight || 420);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, (el.clientWidth || 600) / (el.clientHeight || 420), 0.1, 50);
    camera.position.set(0, 1.52, 1.35);
    camera.lookAt(0, 1.38, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(1.5, 2.5, 2); scene.add(key);
    const fill = new THREE.DirectionalLight(0xddeeff, 0.8); fill.position.set(-2, 1.5, 1.5); scene.add(fill);
    const gltf = await new GLTFLoader().loadAsync(avatarUrl);
    const model = gltf.scene;
    scene.add(model);
    const bones = {};
    model.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (o.isMesh || o.isSkinnedMesh) {
        o.frustumCulled = false;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { if (m) { m.metalness = 0; m.roughness = 0.85; } });
      }
    });
    // T-pose -> arms down
    if (bones.LeftArm) bones.LeftArm.rotation.z += 1.15;
    if (bones.RightArm) bones.RightArm.rotation.z -= 1.15;
    if (bones.LeftForeArm) bones.LeftForeArm.rotation.z += 0.15;
    if (bones.RightForeArm) bones.RightForeArm.rotation.z -= 0.15;
    const head = bones.Head, neck = bones.Neck, spine = bones.Spine2 || bones.Spine;
    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      const t = clock.getElapsedTime();
      const speaking = speakingRef.current;
      if (head) {
        head.rotation.y = Math.sin(t * 0.6) * 0.08;
        head.rotation.x = speaking ? Math.sin(t * 7) * 0.045 + 0.03 : Math.sin(t * 0.9) * 0.02;
        head.rotation.z = Math.sin(t * 0.5) * 0.03;
      }
      if (spine) spine.rotation.y = Math.sin(t * 0.4) * 0.03;
      model.position.y = Math.sin(t * 1.6) * 0.004;
      renderer.render(scene, camera);
    });
    headRef.current = null;
    setAvatarState("ready");
  }

  async function speak(data) {
    if (data.audio_base64) {
      try {
        if (headRef.current) {
          const ctx = new (window.AudioContext || window.webkitAudioContext)();
          const buffer = await ctx.decodeAudioData(base64ToArrayBuffer(data.audio_base64));
          await headRef.current.speakAudio({
            audio: buffer,
            words: data.words || [],
            wtimes: data.wtimes || [],
            wdurations: data.wdurations || [],
          });
          return;
        }
        throw new Error("avatar not ready");
      } catch {
        try {
          const blob = new Blob([base64ToArrayBuffer(data.audio_base64)], { type: "audio/mpeg" });
          const audio = new Audio(URL.createObjectURL(blob));
          speakingRef.current = true;
          audio.onended = () => { speakingRef.current = false; };
          await audio.play();
          return;
        } catch { speakingRef.current = false; }
      }
    }
    // Last fallback: browser voice so the doctor still speaks.
    try {
      const text = (data.reply || "").replace(/\[Demo fallback[^\]]*\]\s*/g, "");
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = /[\u0900-\u097F]|hai|aap|bukhar|dard/i.test(text) ? "hi-IN" : "en-IN";
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utter);
    } catch {}
  }

  async function handleReply(data, userText) {
    setMessages((m) => [
      ...m,
      ...(userText ? [{ role: "user", content: userText }] : []),
      { role: "assistant", content: data.reply },
    ]);
    await speak(data);
  }

  async function sendText(e) {
    e.preventDefault();
    if (!input.trim() || busy) return;
    const text = input.trim();
    setInput(""); setBusy(true); setError("");
    try {
      const history = messages.slice(-8).map((m) => ({ role: m.role, content: m.content }));
      const data = await apiFetch("/api/consult/chat", {
        method: "POST",
        body: JSON.stringify({ message: text, history }),
      });
      await handleReply(data, text);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function toggleMic() {
    if (recording) { recorderRef.current?.stop(); return; }
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => chunksRef.current.push(ev.data);
      recorder.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const form = new FormData();
        form.append("file", blob, "voice.webm");
        setBusy(true);
        try {
          const data = await apiFetch("/api/consult/voice", { method: "POST", body: form });
          await handleReply(data, `🎤 ${data.transcript}`);
        } catch (err) { setError(err.message); } finally { setBusy(false); }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setError("Microphone permission denied or not available. Please allow mic access, or type your symptoms.");
    }
  }

  async function bookAppointment(e) {
    e.preventDefault();
    setBookingMsg(""); setError("");
    try {
      const appt = await apiFetch("/api/appointments", {
        method: "POST",
        body: JSON.stringify({ ...booking, doctor_id: doctors[0]?.id || null, source: "ai-consult" }),
      });
      setBookingMsg(`✅ Appointment booked for ${appt.patient_name} on ${appt.date} at ${appt.time_slot}. Clinic will confirm on your phone.`);
    } catch (err) { setError(err.message); }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">3D AI Doctor — Free Consultation (Triage)</h1>
      <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200">
        ⚠️ <b>Medical disclaimer:</b> {config?.disclaimer ||
          "This AI provides only initial symptom triage and general guidance. It is not a substitute for a real doctor, does not give a confirmed diagnosis, and does not prescribe restricted medicines."}
        {config && !config.groq_configured && (
          <span className="mt-1 block font-medium">Note: GROQ_API_KEY is not set on the server, so replies are clearly-labelled demo fallback triage and voice input is disabled.</span>
        )}
      </p>
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className={cardCls}>
          <div className="relative">
          <div ref={avatarRef} className="relative h-[420px] w-full overflow-hidden rounded-xl bg-gradient-to-b from-teal-50 to-slate-100">
            <div ref={canvasRef} className="absolute inset-0" />
            {avatarState !== "ready" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                <div className="text-7xl">👨‍⚕️</div>
                {avatarState === "loading" && <p className="mt-3 text-sm text-slate-500">Loading 3D doctor avatar…</p>}
                {avatarState === "placeholder" && (
                  <p className="mt-3 text-sm text-slate-600">
                    Loading the 3D doctor avatar. Text/voice triage below works with voice reply.
                  </p>
                )}
                {avatarState === "error" && (
                  <p className="mt-3 text-sm text-red-600">
                    Avatar could not load ({avatarError}). Check AVATAR_GLB_URL is a public .glb with ARKit/Oculus viseme morph targets.
                    Chat and voice reply still work.
                  </p>
                )}
              </div>
            )}
          </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button onClick={toggleMic} disabled={busy}
              className={`flex-1 rounded-lg px-4 py-3 font-semibold text-white disabled:opacity-50 ${recording ? "bg-red-600 animate-pulse" : "bg-teal-600 hover:bg-teal-700"}`}>
              {recording ? "⏹ Stop & Send Voice" : "🎤 Boliye (Mic)"}
            </button>
          </div>
          <form onSubmit={sendText} className="mt-3 flex gap-2">
            <input className={inputCls} placeholder="Ya type kijiye: mujhe 2 din se bukhaar aur khansi hai…" value={input} onChange={(e) => setInput(e.target.value)} />
            <button className={btnCls} disabled={busy}>{busy ? "…" : "Send"}</button>
          </form>
        </section>

        <div className="space-y-5">
          <section className={`${cardCls} max-h-[420px] overflow-y-auto`}>
            <h2 className="font-semibold">Consultation</h2>
            <div className="mt-3 space-y-3">
              {messages.map((m, i) => (
                <div key={i} className={`rounded-xl p-3 text-sm ${m.role === "user" ? "ml-8 bg-teal-50 text-teal-900" : "mr-8 bg-slate-100"}`}>
                  <b>{m.role === "user" ? "Aap" : "AI Doctor"}:</b> {m.content}
                </div>
              ))}
              {busy && <p className="text-sm text-slate-500">AI Doctor soch raha hai…</p>}
            </div>
          </section>

          <section className={cardCls}>
            <h2 className="font-semibold">📅 Book Real Doctor Appointment</h2>
            {doctors[0] && <p className="mt-1 text-sm text-slate-500">{doctors[0].name} · {doctors[0].specialization} · {doctors[0].clinic_name}</p>}
            {bookingMsg && <p className="mt-2 rounded-lg bg-teal-50 p-3 text-sm text-teal-800">{bookingMsg}</p>}
            <form onSubmit={bookAppointment} className="mt-3 space-y-2">
              <input className={inputCls} placeholder="Patient name *" required value={booking.patient_name} onChange={(e) => setBooking({ ...booking, patient_name: e.target.value })} />
              <input className={inputCls} placeholder="Mobile / WhatsApp number" value={booking.phone} onChange={(e) => setBooking({ ...booking, phone: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <input className={inputCls} type="date" required value={booking.date} onChange={(e) => setBooking({ ...booking, date: e.target.value })} />
                <select className={inputCls} value={booking.time_slot} onChange={(e) => setBooking({ ...booking, time_slot: e.target.value })} required>
                  {(doctors[0]?.opd_slots || []).map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
              <input className={inputCls} placeholder="Reason / symptoms" value={booking.reason} onChange={(e) => setBooking({ ...booking, reason: e.target.value })} />
              <button className={`${btnCls} w-full`}>Book Real Doctor Appointment</button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
