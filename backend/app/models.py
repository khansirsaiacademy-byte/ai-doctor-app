import json
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from .database import Base


def utcnow():
    return datetime.now(timezone.utc)


class Doctor(Base):
    __tablename__ = "doctors"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False)
    specialization = Column(String(200), default="General Physician")
    qualification = Column(String(200), default="MBBS")
    clinic_name = Column(String(200), default="AI Doctor Clinic")
    phone = Column(String(50), default="")
    email = Column(String(200), default="")
    opd_slots = Column(Text, default="[]")  # JSON list of strings
    created_at = Column(DateTime(timezone=True), default=utcnow)

    def to_dict(self):
        try:
            slots = json.loads(self.opd_slots or "[]")
        except Exception:
            slots = []
        return {
            "id": self.id, "name": self.name, "specialization": self.specialization,
            "qualification": self.qualification, "clinic_name": self.clinic_name,
            "phone": self.phone, "email": self.email, "opd_slots": slots,
        }


class Patient(Base):
    __tablename__ = "patients"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(200), nullable=False, index=True)
    phone = Column(String(50), default="", index=True)
    age = Column(Integer, nullable=True)
    gender = Column(String(30), default="")
    address = Column(Text, default="")
    medical_history = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)
    visits = relationship("Visit", back_populates="patient", cascade="all, delete-orphan")
    prescriptions = relationship("Prescription", back_populates="patient", cascade="all, delete-orphan")
    tracker_entries = relationship("TrackerEntry", back_populates="patient", cascade="all, delete-orphan")

    def to_dict(self):
        return {
            "id": self.id, "name": self.name, "phone": self.phone, "age": self.age,
            "gender": self.gender, "address": self.address,
            "medical_history": self.medical_history,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Appointment(Base):
    __tablename__ = "appointments"
    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=True)
    patient_name = Column(String(200), nullable=False)
    phone = Column(String(50), default="")
    doctor_id = Column(Integer, ForeignKey("doctors.id"), nullable=True)
    date = Column(String(20), nullable=False)       # YYYY-MM-DD
    time_slot = Column(String(100), nullable=False)
    reason = Column(Text, default="")
    status = Column(String(30), default="booked")   # booked/confirmed/completed/cancelled
    source = Column(String(50), default="dashboard")  # dashboard/ai-consult
    created_at = Column(DateTime(timezone=True), default=utcnow)

    def to_dict(self):
        return {
            "id": self.id, "patient_id": self.patient_id, "patient_name": self.patient_name,
            "phone": self.phone, "doctor_id": self.doctor_id, "date": self.date,
            "time_slot": self.time_slot, "reason": self.reason, "status": self.status,
            "source": self.source,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Visit(Base):
    __tablename__ = "visits"
    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False, index=True)
    doctor_id = Column(Integer, ForeignKey("doctors.id"), nullable=True)
    date = Column(String(20), default="")
    symptoms = Column(Text, default="")
    diagnosis_notes = Column(Text, default="")
    lab_notes = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)
    patient = relationship("Patient", back_populates="visits")

    def to_dict(self):
        return {
            "id": self.id, "patient_id": self.patient_id, "doctor_id": self.doctor_id,
            "date": self.date, "symptoms": self.symptoms,
            "diagnosis_notes": self.diagnosis_notes, "lab_notes": self.lab_notes,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class Prescription(Base):
    __tablename__ = "prescriptions"
    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False, index=True)
    visit_id = Column(Integer, ForeignKey("visits.id"), nullable=True)
    medicines = Column(Text, nullable=False)
    instructions = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)
    patient = relationship("Patient", back_populates="prescriptions")

    def to_dict(self):
        return {
            "id": self.id, "patient_id": self.patient_id, "visit_id": self.visit_id,
            "medicines": self.medicines, "instructions": self.instructions,
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }


class TrackerEntry(Base):
    __tablename__ = "tracker_entries"
    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False, index=True)
    medicine_schedule = Column(Text, default="")
    status = Column(String(20), nullable=False)  # Better / Same / Worse
    symptoms = Column(Text, default="")
    severity = Column(String(20), default="mild")  # mild/moderate/severe
    is_red_flag = Column(Boolean, default=False)
    webhook_sent = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    patient = relationship("Patient", back_populates="tracker_entries")

    def to_dict(self):
        return {
            "id": self.id, "patient_id": self.patient_id,
            "patient_name": self.patient.name if self.patient else None,
            "patient_phone": self.patient.phone if self.patient else None,
            "medicine_schedule": self.medicine_schedule, "status": self.status,
            "symptoms": self.symptoms, "severity": self.severity,
            "is_red_flag": bool(self.is_red_flag), "webhook_sent": bool(self.webhook_sent),
            "created_at": self.created_at.isoformat() if self.created_at else None,
        }
