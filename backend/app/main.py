import json
import os
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import models, schemas, services
from .auth import check_admin_credentials, create_token, require_admin
from .database import Base, SessionLocal, engine, get_db

app = FastAPI(title="AI Doctor Management API", version="1.0.0")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
)

DEFAULT_SLOTS = [
    "10:00 AM", "10:30 AM", "11:00 AM", "11:30 AM", "12:00 PM", "12:30 PM",
    "5:00 PM", "5:30 PM", "6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM",
]


def seed_if_empty():
    db = SessionLocal()
    try:
        if db.query(models.Doctor).count() == 0:
            db.add(models.Doctor(
                name=os.getenv("DOCTOR_NAME", "Dr. Demo Doctor"),
                specialization=os.getenv("DOCTOR_SPECIALIZATION", "General Physician"),
                qualification="MBBS",
                clinic_name=os.getenv("CLINIC_NAME", "AI Doctor Clinic"),
                phone="", email="",
                opd_slots=json.dumps(DEFAULT_SLOTS),
            ))
            db.commit()
    finally:
        db.close()


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)
    seed_if_empty()


# ---------- public ----------
@app.get("/health")
def health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok", "service": "ai-doctor-backend"}


@app.get("/api/config")
def public_config():
    return {
        "avatar_url": os.getenv("AVATAR_GLB_URL", "").strip() or "/avatars/doctor.glb",
        "avatar_is_sample": not os.getenv("AVATAR_GLB_URL", "").strip(),
        "groq_configured": bool(services.groq_key()),
        "webhook_configured": bool(os.getenv("N8N_WEBHOOK_URL", "").strip()),
        "disclaimer": services.DISCLAIMER,
        "clinic_name": os.getenv("CLINIC_NAME", "AI Doctor Clinic"),
    }


@app.get("/api/doctors")
def list_doctors(db: Session = Depends(get_db)):
    return [d.to_dict() for d in db.query(models.Doctor).order_by(models.Doctor.id).all()]


@app.post("/api/auth/login")
def login(payload: schemas.LoginIn):
    if not check_admin_credentials(payload.email, payload.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    return {"access_token": create_token(payload.email.strip().lower()), "token_type": "bearer"}


@app.post("/api/appointments", status_code=201)
async def create_appointment(payload: schemas.AppointmentIn, db: Session = Depends(get_db)):
    """Public booking (used by /consult 'Book Real Doctor Appointment' and dashboard)."""
    if not payload.patient_name.strip() or not payload.date or not payload.time_slot:
        raise HTTPException(status_code=422, detail="patient_name, date and time_slot are required")
    doctor_id = payload.doctor_id
    if doctor_id is None:
        first = db.query(models.Doctor).order_by(models.Doctor.id).first()
        doctor_id = first.id if first else None
    appt = models.Appointment(**{**payload.model_dump(), "doctor_id": doctor_id})
    db.add(appt)
    db.commit()
    db.refresh(appt)
    result = appt.to_dict()
    result.update(await services.sync_appointment_to_frappe(result))
    return result


# ---------- consult (public) ----------
async def _consult_reply(message: str, history=None):
    try:
        reply = await services.groq_chat(message, history)
    except Exception as exc:
        import logging; logging.getLogger(__name__).exception("Consult AI failed, using fallback: %s", exc)
        reply = services.fallback_triage(message).replace("GROQ_API_KEY not configured", "AI service temporarily unavailable")
    audio_b64, words, wtimes, wdurations = await services.synthesize_tts(reply)
    return {
        "reply": reply,
        "audio_base64": audio_b64,  # mp3, may be null if TTS network unavailable
        "audio_format": "mp3" if audio_b64 else None,
        "words": words, "wtimes": wtimes, "wdurations": wdurations,
        "groq_configured": bool(services.groq_key()),
        "tts_engine": services.TTS_ENGINE.get("last"),
        "disclaimer": services.DISCLAIMER,
    }


@app.post("/api/consult/chat")
async def consult_chat(payload: schemas.ConsultChatIn):
    if not payload.message.strip():
        raise HTTPException(status_code=422, detail="message is required")
    return await _consult_reply(payload.message.strip(), payload.history)


@app.post("/api/consult/voice")
async def consult_voice(file: UploadFile = File(...)):
    if not services.groq_key():
        raise HTTPException(
            status_code=503,
            detail="Voice consultation is not configured: set GROQ_API_KEY on the server. Text chat still works.",
        )
    audio = await file.read()
    if not audio:
        raise HTTPException(status_code=422, detail="Empty audio file")
    try:
        transcript = await services.groq_transcribe(audio, file.filename, file.content_type)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Speech-to-text failed: {exc}")
    if not transcript:
        raise HTTPException(status_code=422, detail="Could not understand the audio, please try again")
    result = await _consult_reply(transcript)
    result["transcript"] = transcript
    return result


# ---------- admin: doctors ----------
@app.put("/api/doctors/{doctor_id}", dependencies=[Depends(require_admin)])
def update_doctor(doctor_id: int, payload: schemas.DoctorIn, db: Session = Depends(get_db)):
    doctor = db.get(models.Doctor, doctor_id)
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")
    data = payload.model_dump()
    data["opd_slots"] = json.dumps(data["opd_slots"])
    for k, v in data.items():
        setattr(doctor, k, v)
    db.commit()
    db.refresh(doctor)
    return doctor.to_dict()


# ---------- admin: patients / EMR ----------
@app.get("/api/patients", dependencies=[Depends(require_admin)])
def list_patients(db: Session = Depends(get_db)):
    return [p.to_dict() for p in db.query(models.Patient).order_by(models.Patient.id.desc()).all()]


@app.post("/api/patients", status_code=201, dependencies=[Depends(require_admin)])
def create_patient(payload: schemas.PatientIn, db: Session = Depends(get_db)):
    patient = models.Patient(**payload.model_dump())
    db.add(patient)
    db.commit()
    db.refresh(patient)
    return patient.to_dict()


@app.get("/api/patients/{patient_id}", dependencies=[Depends(require_admin)])
def get_patient(patient_id: int, db: Session = Depends(get_db)):
    patient = db.get(models.Patient, patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    data = patient.to_dict()
    data["visits"] = [v.to_dict() for v in sorted(patient.visits, key=lambda x: x.id, reverse=True)]
    data["prescriptions"] = [p.to_dict() for p in sorted(patient.prescriptions, key=lambda x: x.id, reverse=True)]
    data["tracker_entries"] = [t.to_dict() for t in sorted(patient.tracker_entries, key=lambda x: x.id, reverse=True)]
    data["appointments"] = [
        a.to_dict() for a in db.query(models.Appointment)
        .filter(models.Appointment.patient_id == patient_id)
        .order_by(models.Appointment.id.desc()).all()
    ]
    return data


@app.post("/api/visits", status_code=201, dependencies=[Depends(require_admin)])
def create_visit(payload: schemas.VisitIn, db: Session = Depends(get_db)):
    if not db.get(models.Patient, payload.patient_id):
        raise HTTPException(status_code=404, detail="Patient not found")
    visit = models.Visit(**payload.model_dump())
    db.add(visit)
    db.commit()
    db.refresh(visit)
    return visit.to_dict()


@app.post("/api/prescriptions", status_code=201, dependencies=[Depends(require_admin)])
def create_prescription(payload: schemas.PrescriptionIn, db: Session = Depends(get_db)):
    if not db.get(models.Patient, payload.patient_id):
        raise HTTPException(status_code=404, detail="Patient not found")
    rx = models.Prescription(**payload.model_dump())
    db.add(rx)
    db.commit()
    db.refresh(rx)
    return rx.to_dict()


# ---------- admin: appointments ----------
@app.get("/api/appointments", dependencies=[Depends(require_admin)])
def list_appointments(db: Session = Depends(get_db)):
    return [a.to_dict() for a in db.query(models.Appointment).order_by(models.Appointment.id.desc()).all()]


@app.patch("/api/appointments/{appointment_id}", dependencies=[Depends(require_admin)])
def update_appointment_status(appointment_id: int, payload: schemas.AppointmentStatusIn, db: Session = Depends(get_db)):
    if payload.status not in ("booked", "confirmed", "completed", "cancelled"):
        raise HTTPException(status_code=422, detail="status must be booked/confirmed/completed/cancelled")
    appt = db.get(models.Appointment, appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    appt.status = payload.status
    db.commit()
    db.refresh(appt)
    return appt.to_dict()


# ---------- admin: tracker + red-flag webhook ----------
@app.get("/api/tracker", dependencies=[Depends(require_admin)])
def list_tracker(db: Session = Depends(get_db)):
    return [t.to_dict() for t in db.query(models.TrackerEntry).order_by(models.TrackerEntry.id.desc()).all()]


@app.get("/api/tracker/red-flags", dependencies=[Depends(require_admin)])
def list_red_flags(db: Session = Depends(get_db)):
    rows = (
        db.query(models.TrackerEntry)
        .filter(models.TrackerEntry.is_red_flag.is_(True))
        .order_by(models.TrackerEntry.id.desc()).all()
    )
    return [t.to_dict() for t in rows]


@app.post("/api/tracker", status_code=201, dependencies=[Depends(require_admin)])
async def create_tracker_entry(payload: schemas.TrackerIn, db: Session = Depends(get_db)):
    if payload.status not in ("Better", "Same", "Worse"):
        raise HTTPException(status_code=422, detail="status must be Better, Same or Worse")
    patient = db.get(models.Patient, payload.patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    red_flag = services.is_red_flag(payload.status, payload.severity, payload.symptoms)
    entry = models.TrackerEntry(**payload.model_dump(), is_red_flag=red_flag, webhook_sent=False)
    db.add(entry)
    db.commit()
    db.refresh(entry)
    webhook_configured = bool(os.getenv("N8N_WEBHOOK_URL", "").strip())
    webhook_sent = False
    if red_flag and webhook_configured:
        webhook_sent = await services.fire_webhook({
            "event": "red_flag_alert",
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "patient": {"id": patient.id, "name": patient.name, "phone": patient.phone},
            "tracker": entry.to_dict(),
            "message": f"RED FLAG: {patient.name} ({patient.phone}) reported '{payload.status}' / severity {payload.severity}. Symptoms: {payload.symptoms}",
        })
        entry.webhook_sent = webhook_sent
        db.commit()
        db.refresh(entry)
    result = entry.to_dict()
    result["webhook_configured"] = webhook_configured
    result["webhook_sent"] = webhook_sent
    return result
