from typing import List, Optional
from pydantic import BaseModel, Field


class LoginIn(BaseModel):
    email: str
    password: str


class DoctorIn(BaseModel):
    name: str
    specialization: str = "General Physician"
    qualification: str = "MBBS"
    clinic_name: str = "AI Doctor Clinic"
    phone: str = ""
    email: str = ""
    opd_slots: List[str] = Field(default_factory=list)


class PatientIn(BaseModel):
    name: str
    phone: str = ""
    age: Optional[int] = None
    gender: str = ""
    address: str = ""
    medical_history: str = ""


class AppointmentIn(BaseModel):
    patient_name: str
    phone: str = ""
    patient_id: Optional[int] = None
    doctor_id: Optional[int] = None
    date: str
    time_slot: str
    reason: str = ""
    source: str = "dashboard"


class AppointmentStatusIn(BaseModel):
    status: str


class VisitIn(BaseModel):
    patient_id: int
    doctor_id: Optional[int] = None
    date: str = ""
    symptoms: str = ""
    diagnosis_notes: str = ""
    lab_notes: str = ""


class PrescriptionIn(BaseModel):
    patient_id: int
    visit_id: Optional[int] = None
    medicines: str
    instructions: str = ""


class TrackerIn(BaseModel):
    patient_id: int
    medicine_schedule: str = ""
    status: str  # Better / Same / Worse
    symptoms: str = ""
    severity: str = "mild"


class ChatMessage(BaseModel):
    role: str
    content: str


class ConsultChatIn(BaseModel):
    message: str
    history: List[ChatMessage] = Field(default_factory=list)
