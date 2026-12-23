"""Groq LLM/STT, edge-tts voice, n8n webhook. All degrade gracefully."""
import asyncio
import logging
import base64
import os
import re

import httpx

logger = logging.getLogger(__name__)
GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
GROQ_LLM_MODEL = os.getenv("GROQ_LLM_MODEL", "openai/gpt-oss-120b")
GROQ_STT_MODEL = os.getenv("GROQ_STT_MODEL", "whisper-large-v3-turbo")

DISCLAIMER = (
    "This AI assistant provides only initial symptom triage and general guidance. "
    "It is not a substitute for a real doctor, does not give a confirmed diagnosis, "
    "and does not prescribe restricted medicines. For emergencies call your local "
    "emergency number or visit the nearest hospital immediately."
)

SYSTEM_PROMPT = """You are a safe AI medical triage assistant for a doctor's clinic in India.
Reply in the same language style as the patient: Hindi/Hinglish (Roman Hindi) if they use it, otherwise simple English. Keep replies short (max ~100 words), warm and clear. Never repeat a word or phrase; write each sentence once and stop.

STRICT SAFETY RULES:
- You ONLY do initial symptom triage and basic general guidance. You are NOT a doctor.
- NEVER give a confirmed/certain diagnosis. Use words like "ho sakta hai / could be" and explain a real doctor must examine.
- NEVER prescribe restricted, prescription-only, antibiotic, steroid, or controlled medicines, and never give medicine dosages. You may mention only general self-care (rest, fluids, temperature monitoring) without specific drug names/doses.
- RED FLAGS: chest pain/pressure, difficulty breathing, severe bleeding, unconsciousness/fainting, stroke signs (face/arm weakness, speech trouble), severe allergic reaction, suicidal thoughts, high fever in infants, severe abdominal pain, vomiting blood, seizures. If any red flag is present, immediately tell the patient to go to the nearest hospital / call emergency services NOW, do not continue routine triage.
- Ask 1-2 focused follow-up questions (duration, severity, fever, existing conditions) when safe.
- Always encourage booking a real doctor appointment at this clinic for proper checkup, especially if symptoms persist or worsen.
- Do not ask for payment, OTP, passwords, or sensitive personal data.
- End with a short reminder that this is triage only, not a diagnosis."""

RED_FLAG_KEYWORDS = [
    "chest pain", "breathless", "difficulty breathing", "saans", "bleeding", "khoon",
    "unconscious", "behosh", "faint", "seizure", "stroke", "vomiting blood",
    "severe pain", "bahut tez dard", "suicidal", "allergic reaction",
]


def groq_key() -> str:
    return os.getenv("GROQ_API_KEY", "").strip()


def is_red_flag(status: str, severity: str, symptoms: str) -> bool:
    if status.strip().lower() == "worse":
        return True
    if severity.strip().lower() in ("severe", "high", "critical"):
        return True
    text = (symptoms or "").lower()
    return any(k in text for k in RED_FLAG_KEYWORDS)


def fallback_triage(message: str) -> str:
    """Clearly-labelled safe fallback when GROQ_API_KEY is not configured."""
    text = (message or "").lower()
    if any(k in text for k in RED_FLAG_KEYWORDS):
        return (
            "[Demo fallback — GROQ_API_KEY not configured] Aapke symptoms serious ho sakte hain. "
            "Kripya turant nearest hospital jayein ya emergency number par call karein. "
            "Yeh sirf initial triage hai, diagnosis nahi. Real doctor se turant checkup karwayein."
        )
    return (
        "[Demo fallback — GROQ_API_KEY not configured] Dhanyavaad, aapne apni takleef batayi. "
        "Main sirf initial triage kar sakta hoon, pakka diagnosis ya dawa nahi de sakta. "
        "Kripya batayein: yeh takleef kab se hai, bukhaar hai kya, aur dard kitna tez hai? "
        "Agar symptoms badhein to turant hospital jayein. Sahi checkup ke liye neeche "
        "'Book Real Doctor Appointment' se real doctor ki appointment book karein."
    )


async def groq_chat(message: str, history=None) -> str:
    key = groq_key()
    if not key:
        return fallback_triage(message)
    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for h in (history or [])[-8:]:
        role = h.role if h.role in ("user", "assistant") else "user"
        messages.append({"role": role, "content": h.content[:2000]})
    messages.append({"role": "user", "content": message[:4000]})
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            GROQ_CHAT_URL,
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
            json={"model": GROQ_LLM_MODEL, "messages": messages, "temperature": 0.4, "max_tokens": 350, "frequency_penalty": 0.6, "presence_penalty": 0.3},
        )
        if resp.status_code >= 400:
            logger.error("Groq chat failed %s: %s", resp.status_code, resp.text[:500])
        resp.raise_for_status()
        data = resp.json()
    return data["choices"][0]["message"]["content"].strip()


async def groq_transcribe(audio_bytes: bytes, filename: str, content_type: str) -> str:
    key = groq_key()
    if not key:
        raise RuntimeError("GROQ_API_KEY is not configured")
    async with httpx.AsyncClient(timeout=90) as client:
        resp = await client.post(
            GROQ_STT_URL,
            headers={"Authorization": f"Bearer {key}"},
            data={"model": GROQ_STT_MODEL, "response_format": "json"},
            files={"file": (filename or "voice.webm", audio_bytes, content_type or "audio/webm")},
        )
        resp.raise_for_status()
        return (resp.json().get("text") or "").strip()


def _pick_voice(text: str) -> str:
    # Devanagari or common Hinglish words -> Hindi voice, else Indian English.
    if re.search(r"[\u0900-\u097F]", text):
        return os.getenv("EDGE_TTS_VOICE_HI", "hi-IN-MadhurNeural")
    hinglish = ["hai", "kripya", "aap", "bukhaar", "dard", "doctor se", "karwayein", "nahi", "ho sakta"]
    low = text.lower()
    if sum(1 for w in hinglish if w in low) >= 2:
        return os.getenv("EDGE_TTS_VOICE_HI", "hi-IN-MadhurNeural")
    return os.getenv("EDGE_TTS_VOICE_EN", "en-IN-PrabhatNeural")


def word_timings(text: str):
    """Estimated word timings for TalkingHead speakAudio lip-sync (milliseconds)."""
    words = re.findall(r"\S+", text)
    wtimes, wdurations, t = [], [], 0
    for w in words:
        dur = max(180, min(650, 90 + len(w) * 55))
        wtimes.append(t)
        wdurations.append(dur)
        t += dur
    return words, wtimes, wdurations


TTS_ENGINE = {"last": None}

async def synthesize_tts(text: str):
    """Return (audio_base64_or_None, words, wtimes, wdurations). Never raises."""
    words, wtimes, wdurations = word_timings(text)
    try:
        import edge_tts  # local import so a broken TTS install never blocks startup

        # Strip the demo-fallback label from spoken audio; it stays visible in text.
        spoken = re.sub(r"\[Demo fallback[^\]]*\]\s*", "", text)
        communicate = edge_tts.Communicate(spoken[:1500], _pick_voice(spoken))
        chunks = []

        async def _collect():
            async for chunk in communicate.stream():
                if chunk["type"] == "audio":
                    chunks.append(chunk["data"])

        await asyncio.wait_for(_collect(), timeout=30)
        audio = b"".join(chunks)
        if not audio:
            raise RuntimeError("edge-tts returned no audio")
        TTS_ENGINE["last"] = "edge-tts"
        return base64.b64encode(audio).decode(), words, wtimes, wdurations
    except Exception as exc:
        logger.warning("edge-tts failed, trying gTTS: %s", exc)
    # Fallback: gTTS (Google Translate TTS) — edge-tts endpoint is blocked on some VPS networks.
    try:
        import io
        from gtts import gTTS

        spoken = re.sub(r"\[Demo fallback[^\]]*\]\s*", "", text)
        lang = "hi" if _pick_voice(spoken).startswith("hi") else "en"
        buf = io.BytesIO()
        await asyncio.wait_for(
            asyncio.to_thread(lambda: gTTS(spoken[:900], lang=lang).write_to_fp(buf)), timeout=30
        )
        audio = buf.getvalue()
        if audio:
            TTS_ENGINE["last"] = "gtts"
            return base64.b64encode(audio).decode(), words, wtimes, wdurations
    except Exception as exc:
        logger.warning("gTTS failed: %s", exc)
    return None, words, wtimes, wdurations


async def fire_webhook(payload: dict) -> bool:
    url = os.getenv("N8N_WEBHOOK_URL", "").strip()
    if not url:
        return False
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            resp = await client.post(url, json=payload)
            return resp.status_code < 400
    except Exception:
        return False


# ---------- Frappe Healthcare (HMS) sync ----------
def frappe_configured() -> bool:
    return bool(os.getenv("FRAPPE_BASE_URL", "").strip()
                and os.getenv("FRAPPE_API_KEY", "").strip()
                and os.getenv("FRAPPE_API_SECRET", "").strip())


async def _frappe(client, method, path, **kw):
    base = os.getenv("FRAPPE_BASE_URL", "").strip().rstrip("/")
    headers = {"Authorization": "token {}:{}".format(
        os.getenv("FRAPPE_API_KEY", "").strip(),
        os.getenv("FRAPPE_API_SECRET", "").strip())}
    resp = await client.request(method, f"{base}{path}", headers=headers, timeout=20, **kw)
    if resp.status_code >= 400:
        raise RuntimeError(f"Frappe {resp.status_code} {path}: {resp.text[:500]}")
    resp.raise_for_status()
    return resp.json()


async def sync_appointment_to_frappe(appt: dict) -> dict:
    """Create Patient + Patient Appointment in Frappe Healthcare. Graceful failure."""
    if not frappe_configured():
        return {"frappe_synced": False, "frappe_error": "not configured"}
    import httpx
    company = os.getenv("FRAPPE_COMPANY", "Khan sir's AI academy").strip()
    department = os.getenv("FRAPPE_DEPARTMENT", "General Medicine").strip()
    try:
        async with httpx.AsyncClient() as client:
            # ensure department + appointment type
            for doctype, doc in [
                ("Medical Department", {"department": department}),
                ("Appointment Type", {"appointment_type": "General"}),
            ]:
                try:
                    await _frappe(client, "POST", f"/api/resource/{doctype}", json=doc)
                except Exception:
                    pass  # already exists
            # find or create patient by mobile, else by name
            patient = None
            if appt.get("phone"):
                found = await _frappe(client, "GET", "/api/resource/Patient",
                                      params={"filters": f'[["mobile","=","{appt["phone"]}"]]',
                                              "fields": '["name"]', "limit_page_length": 1})
                rows = found.get("data") or []
                if rows:
                    patient = rows[0]["name"]
            if not patient:
                first = (appt.get("patient_name") or "Patient").strip()
                created = await _frappe(client, "POST", "/api/resource/Patient", json={
                    "first_name": first, "sex": "Other",
                    "mobile": appt.get("phone") or "", "status": "Active"})
                patient = created["data"]["name"]
            time_slot = (appt.get("time_slot") or "10:00").strip()
            raw_time = time_slot.split("-")[0].strip()
            appt_time = "10:00:00"
            for fmt in ("%I:%M %p", "%I:%M%p", "%H:%M", "%H:%M:%S"):
                try:
                    from datetime import datetime as _dt
                    appt_time = _dt.strptime(raw_time, fmt).strftime("%H:%M:%S")
                    break
                except ValueError:
                    continue
            # ensure a practitioner (HMS requires one on appointments)
            practitioner = None
            prac_name = os.getenv("FRAPPE_PRACTITIONER", "AI Doctor").strip()
            found = await _frappe(client, "GET", "/api/resource/Healthcare Practitioner",
                                  params={"filters": f'[["first_name","=","{prac_name}"]]',
                                          "fields": '["name"]', "limit_page_length": 1})
            rows = found.get("data") or []
            if rows:
                practitioner = rows[0]["name"]
            else:
                created_p = await _frappe(client, "POST", "/api/resource/Healthcare Practitioner", json={
                    "first_name": prac_name, "department": department, "status": "Active"})
                practitioner = created_p["data"]["name"]
            created = await _frappe(client, "POST", "/api/resource/Patient Appointment", json={
                "patient": patient,
                "appointment_type": "General",
                "appointment_for": "Practitioner",
                "practitioner": practitioner,
                "department": department,
                "company": company,
                "appointment_date": appt.get("date"),
                "appointment_time": appt_time,
                "status": "Open",
                "notes": f"Booked via AI Doctor consult. Reason: {appt.get('reason') or '-'}; "
                         f"Phone: {appt.get('phone') or '-'}; Slot: {time_slot}",
            })
            return {"frappe_synced": True, "frappe_patient": patient,
                    "frappe_appointment": created["data"]["name"]}
    except Exception as exc:
        import logging
        logging.getLogger(__name__).exception("Frappe sync failed: %s", exc)
        return {"frappe_synced": False, "frappe_error": str(exc)[:300]}
