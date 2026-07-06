import React, { useState, useEffect } from "react";
import { ChevronLeft, ChevronDown, Search } from "lucide-react";

// ---- Design tokens ----
const MAROON = "#00AEFF";      // primary accent (was maroon) \u2014 headers, primary buttons, critical status
const MAROON_DIM = "#DCF1FF";  // pale tint for chips/backgrounds
const GREEN = "#00FF52";       // success / positive accent
const GREEN_DIM = "#DFFCEA";
const BLUE = "#00DE94";        // secondary/info accent (links, secondary icons)
const CYAN = "#00FFFF";        // extra accent for small decorative highlights
const INK = "#16232B";         // cool near-black for body text
const PAPER = "#F5FAFC";       // cool off-white background
const CARD = "#FFFFFF";
const SLATE = "#5B6B72";       // cool secondary text
const LINE = "#DCE6EA";        // cool hairline border

const serif = "Georgia, 'Iowan Old Style', 'Times New Roman', serif";
const sans = "-apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif";
const mono = "ui-monospace, 'SF Mono', 'Roboto Mono', monospace";

// ---- Backend connection ----
// Replace this with your deployed backend URL once it's live (see README.md
// in the liver-backend package), e.g. "https://liver-dept-api.onrender.com"
const API_BASE = "https://liver-dept-api-hnoi.onrender.com";

// ---- Mock mode ----
// When true, no real network calls are made — every screen works against an
// in-memory fake backend instead, so the whole app is click-through-able even
// with no server (or when previewed somewhere that can't reach the internet,
// like this artifact). Data resets on refresh. Flip to false once you're
// ready to test against the real backend again.
const MOCK_MODE = false;

const mockDb = { staff: [], patients: [] };
let mockIdCounter = 1;
function mockId(prefix) {
  return `${prefix}-${mockIdCounter++}`;
}

function mockCalculateMeld({ bilirubin, inr, creatinine, sodium, onDialysis }) {
  const b = Math.max(bilirubin, 1.0);
  const i = Math.max(inr, 1.0);
  const c = onDialysis ? 4.0 : Math.min(Math.max(creatinine, 1.0), 4.0);
  const raw = 3.78 * Math.log(b) + 11.2 * Math.log(i) + 9.57 * Math.log(c) + 6.43;
  const meld = Math.min(Math.max(Math.round(raw), 6), 40);
  let meldNa = null;
  if (sodium !== null && sodium !== undefined) {
    const na = Math.min(Math.max(sodium, 125), 137);
    if (meld > 11) {
      const rawNa = meld + 1.32 * (137 - na) - 0.033 * meld * (137 - na);
      meldNa = Math.min(Math.max(Math.round(rawNa), 6), 40);
    } else {
      meldNa = meld;
    }
  }
  return { meld, meldNa };
}

function mockCalculateChildPugh({ bilirubin, albumin, inr, ascitesPoints, encephPoints }) {
  const biliPts = bilirubin < 2 ? 1 : bilirubin <= 3 ? 2 : 3;
  const albPts = albumin > 3.5 ? 1 : albumin >= 2.8 ? 2 : 3;
  const inrPts = inr < 1.7 ? 1 : inr <= 2.3 ? 2 : 3;
  const total = biliPts + albPts + inrPts + ascitesPoints + encephPoints;
  const scoreClass = total <= 6 ? "A" : total <= 9 ? "B" : "C";
  return { total, scoreClass };
}

// Simulates the real backend's responses for every endpoint the app calls,
// using the same validation/scoring logic as the real server.
async function mockApiFetch(path, { method = "GET", body } = {}) {
  await new Promise((r) => setTimeout(r, 250)); // feel like a real network call

  if (path === "/auth/register" && method === "POST") {
    const staff = { id: mockId("staff"), name: body.name, designation: body.designation, city: body.city };
    mockDb.staff.push({ ...staff, pin: body.pin });
    return { token: "mock-token", staff };
  }

  if (path === "/auth/login" && method === "POST") {
    const match = mockDb.staff.find((s) => s.pin === body.pin);
    if (!match) throw new Error("PIN not recognized.");
    const { pin, ...staff } = match;
    return { token: "mock-token", staff };
  }

  if (path === "/patients" && method === "POST") {
    const patient = {
      id: mockId("patient"),
      name: body.name,
      age: body.age,
      sex: body.sex,
      town: body.town,
      referralSource: body.referralSource || null,
      referringDoctor: body.referringDoctor || null,
      phones: body.phones,
      meldReadings: [],
      cpReadings: [],
      endoscopyFindings: [],
      etiologies: [],
      diseaseStatuses: [],
      ddltRegistrations: [],
      patientStatuses: [],
      medications: [],
      medicationChanges: [],
      hccScreenings: [],
    };
    mockDb.patients.push(patient);
    return { patient };
  }

  if (path === "/patients" && method === "GET") {
    const shaped = mockDb.patients.map((p) => {
      const latestMeldR = p.meldReadings[p.meldReadings.length - 1];
      const latestCpR = p.cpReadings[p.cpReadings.length - 1];
      const latestDisease = [...p.diseaseStatuses].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const latestDdlt = [...p.ddltRegistrations].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const latestStatus = [...p.patientStatuses].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      const latestHcc = [...p.hccScreenings].sort((a, b) => a.date.localeCompare(b.date)).slice(-1)[0];
      return {
        id: p.id, name: p.name, age: p.age, sex: p.sex, town: p.town, phones: p.phones,
        meldReadings: p.meldReadings, cpReadings: p.cpReadings, // kept for the search screen's own trend logic
        latestMeld: latestMeldR ? (latestMeldR.meldNa ?? latestMeldR.meld) : null,
        latestChildPugh: latestCpR ? { total: latestCpR.totalScore, class: latestCpR.scoreClass } : null,
        decompensated: latestDisease ? latestDisease.status === "decompensated" : false,
        ddltListed: latestDdlt ? latestDdlt.registered === "yes" : false,
        status: latestStatus ? latestStatus.status : null,
        hccNextDue: latestHcc ? latestHcc.nextDue : null,
      };
    });
    return { patients: shaped };
  }

  let m = path.match(/^\/patients\/([^/]+)\/meld$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { readings: patient.meldReadings };
    if (method === "POST") {
      const { meld, meldNa } = mockCalculateMeld(body);
      const reading = { id: mockId("meld"), date: body.date, bilirubin: body.bilirubin, inr: body.inr, creatinine: body.creatinine, sodium: body.sodium, onDialysis: body.onDialysis, meld, meldNa };
      patient.meldReadings.push(reading);
      return { reading };
    }
  }

  m = path.match(/^\/patients\/([^/]+)\/meld\/([^/]+)$/);
  if (m && method === "DELETE") {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (patient) patient.meldReadings = patient.meldReadings.filter((r) => r.id !== m[2]);
    return null;
  }

  m = path.match(/^\/patients\/([^/]+)\/child-pugh$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { readings: patient.cpReadings };
    if (method === "POST") {
      const { total, scoreClass } = mockCalculateChildPugh(body);
      const reading = { id: mockId("cp"), date: body.date, bilirubin: body.bilirubin, albumin: body.albumin, inr: body.inr, ascitesPoints: body.ascitesPoints, encephPoints: body.encephPoints, totalScore: total, scoreClass };
      patient.cpReadings.push(reading);
      return { reading };
    }
  }

  m = path.match(/^\/patients\/([^/]+)\/child-pugh\/([^/]+)$/);
  if (m && method === "DELETE") {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (patient) patient.cpReadings = patient.cpReadings.filter((r) => r.id !== m[2]);
    return null;
  }

  m = path.match(/^\/patients\/([^/]+)\/endoscopy$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { entries: patient.endoscopyFindings };
    if (method === "POST") {
      const entry = {
        id: mockId("endo"), date: body.date || new Date().toISOString(),
        varices: body.varices, redSigns: body.redSigns || null, gastricVarices: body.gastricVarices,
        phg: body.phg, intervention: body.intervention || null, notes: body.notes || null,
      };
      patient.endoscopyFindings.push(entry);
      return { entry };
    }
  }

  m = path.match(/^\/patients\/([^/]+)\/etiology$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { entries: [...patient.etiologies].reverse() };
    if (method === "POST") {
      const entry = {
        id: mockId("etio"), etiology: body.etiology, supportInfo: body.supportInfo || null,
        notes: body.notes || null, createdAt: new Date().toISOString(),
      };
      patient.etiologies.push(entry);
      return { etiology: entry };
    }
  }

  m = path.match(/^\/patients\/([^/]+)\/disease-status$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { entries: [...patient.diseaseStatuses].reverse() };
    if (method === "POST") {
      const entry = {
        id: mockId("ds"), status: body.status, events: body.events || null,
        eventDetails: body.eventDetails || null, onsetDate: body.onsetDate || null,
        createdAt: new Date().toISOString(),
      };
      patient.diseaseStatuses.push(entry);
      return { entry };
    }
  }

  m = path.match(/^\/patients\/([^/]+)\/ddlt$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { entries: [...patient.ddltRegistrations].reverse() };
    if (method === "POST") {
      const entry = {
        id: mockId("ddlt"), registered: body.registered,
        center: body.registered === "yes" ? body.center : null,
        waitlistNumber: body.registered === "yes" ? body.waitlistNumber : null,
        createdAt: new Date().toISOString(),
      };
      patient.ddltRegistrations.push(entry);
      return { entry };
    }
  }

  m = path.match(/^\/patients\/([^/]+)\/status$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { entries: [...patient.patientStatuses].reverse() };
    if (method === "POST") {
      const entry = {
        id: mockId("status"), status: body.status, details: body.details || null,
        notes: body.notes || null, createdAt: new Date().toISOString(),
      };
      patient.patientStatuses.push(entry);
      return { entry };
    }
  }

  m = path.match(/^\/patients\/([^/]+)\/medications$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { medications: patient.medications, changes: patient.medicationChanges };
    if (method === "POST") {
      const medication = {
        id: mockId("med"), name: body.name, dose: body.dose, frequency: body.frequency,
        status: "Active", startDate: body.date || new Date().toISOString(),
      };
      patient.medications.push(medication);
      const change = {
        id: mockId("medchg"), medicationId: medication.id, medName: medication.name,
        action: "Started", date: medication.startDate, dose: medication.dose, frequency: medication.frequency,
        reason: null,
      };
      patient.medicationChanges.push(change);
      return { medication, change };
    }
  }

  m = path.match(/^\/patients\/([^/]+)\/medications\/([^/]+)\/change$/);
  if (m && method === "POST") {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    const medication = patient.medications.find((med) => med.id === m[2]);
    if (!medication) throw new Error("Medication not found.");
    if (body.action === "Dose/frequency changed") {
      medication.dose = body.dose; medication.frequency = body.frequency;
    } else if (body.action === "Stopped") {
      medication.status = "Stopped";
    } else if (body.action === "Restarted") {
      medication.status = "Active";
      if (body.dose) medication.dose = body.dose;
      if (body.frequency) medication.frequency = body.frequency;
    }
    const change = {
      id: mockId("medchg"), medicationId: medication.id, medName: medication.name,
      action: body.action, date: body.date, dose: medication.dose, frequency: medication.frequency,
      reason: body.reason || null,
    };
    patient.medicationChanges.push(change);
    return { medication, change };
  }

  m = path.match(/^\/patients\/([^/]+)\/hcc$/);
  if (m) {
    const patient = mockDb.patients.find((p) => p.id === m[1]);
    if (!patient) throw new Error("Patient not found.");
    if (method === "GET") return { entries: patient.hccScreenings };
    if (method === "POST") {
      const entry = {
        id: mockId("hcc"), date: body.date, afp: body.afp, modality: body.modality,
        findings: body.findings, lirads: body.lirads || null, nextDue: body.nextDue, notes: body.notes || null,
      };
      patient.hccScreenings.push(entry);
      return { entry };
    }
  }

  throw new Error(`Mock mode: no handler for ${method} ${path}`);
}

async function apiFetch(path, { method = "GET", body, token } = {}) {
  if (MOCK_MODE) return mockApiFetch(path, { method, body });

  let res;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    throw new Error(
      "Couldn't reach the server. Check that the backend is running and API_BASE is set correctly."
    );
  }
  let data = null;
  try {
    data = await res.json();
  } catch (_) {
    // no JSON body (e.g. 204 No Content) — that's fine
  }
  if (!res.ok) {
    throw new Error((data && data.error) || `Request failed (${res.status})`);
  }
  return data;
}

const DESIGNATION_MAP = {
  "Consultant": "CONSULTANT",
  "Registrar": "REGISTRAR",
  "Physician Assistant": "PHYSICIAN_ASSISTANT",
  "Coordinator": "COORDINATOR",
  "Marketing Executive": "MARKETING_EXECUTIVE",
};
const CITY_MAP = { "Chennai": "CHENNAI", "Coimbatore": "COIMBATORE" };
const SEX_MAP = { "Male": "MALE", "Female": "FEMALE", "Other": "OTHER" };
const RELATION_MAP = {
  "Self": "SELF", "Spouse": "SPOUSE", "Son": "SON", "Daughter": "DAUGHTER",
  "Parent": "PARENT", "Sibling": "SIBLING", "Caregiver": "CAREGIVER", "Other": "OTHER",
};

const LOGO_DATA_URI = "data:image/png;base64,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";

// Small numbered tag so each screen can be referred to by number in conversation
function ErrorBanner({ message }) {
  if (!message) return null;
  return (
    <div style={{
      background: "#FBEAE9", border: `1px solid ${MAROON}`, borderRadius: 10,
      padding: "10px 12px", fontSize: 12, color: MAROON, marginBottom: 14, fontFamily: sans,
    }}>{message}</div>
  );
}

function TopBar({ title, onBack }) {
  return (
    <div style={{
      background: MAROON, color: "#fff", padding: "14px 16px 14px 12px",
      display: "flex", alignItems: "center", gap: 6, fontFamily: sans,
    }}>
      {onBack && (
        <button onClick={onBack} style={{ background: "none", border: "none", color: "#fff", padding: 4, cursor: "pointer", display: "flex" }}>
          <ChevronLeft size={22} />
        </button>
      )}
      <span style={{ fontFamily: serif, fontSize: 19, letterSpacing: 0.2 }}>{title}</span>
    </div>
  );
}

// ---- Screen 1: Welcome ----
function WelcomeScreen({ onRegister, onPin }) {
  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "0 32px" }}>
        <img src={LOGO_DATA_URI} alt="GEM Institute of Hepatology & Liver Transplantation" style={{ width: 220, height: "auto", marginBottom: 8 }} />
        <div style={{ fontFamily: sans, fontSize: 12, color: SLATE, textAlign: "center", marginTop: 10, letterSpacing: 0.3 }}>
          Liver Department \u00b7 Patient Record System
        </div>
      </div>
      <div style={{ padding: "0 24px 48px", display: "flex", flexDirection: "column", gap: 12, fontFamily: sans }}>
        <button onClick={onRegister} style={{
          background: MAROON, color: "#fff", border: "none", borderRadius: 10,
          padding: "14px", fontSize: 14.5, fontWeight: 700, cursor: "pointer",
        }}>Register</button>
        <button onClick={onPin} style={{
          background: "none", color: MAROON, border: `1.5px solid ${MAROON}`, borderRadius: 10,
          padding: "14px", fontSize: 14.5, fontWeight: 700, cursor: "pointer",
        }}>Enter PIN</button>
        <div style={{ fontSize: 11, color: SLATE, textAlign: "center", marginTop: 4 }}>
          New staff use Register \u00b7 Returning staff use Enter PIN
        </div>
      </div>
    </div>
  );
}

// ---- Screen 2: Register ----
const DESIGNATIONS = ["Consultant", "Registrar", "Physician Assistant", "Coordinator", "Marketing Executive"];
const CITIES = ["Chennai", "Coimbatore"];

function Field({ label, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, color: SLATE, marginBottom: 6, fontFamily: sans }}>{label}</div>
      {children}
    </div>
  );
}

function Select({ value, onChange, options, placeholder }) {
  return (
    <div style={{ position: "relative" }}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 34px 11px 12px",
          fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box",
          background: CARD, color: value ? INK : SLATE, appearance: "none", cursor: "pointer",
        }}
      >
        <option value="" disabled>{placeholder}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      <ChevronDown size={16} color={SLATE} style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
    </div>
  );
}

function RegisterScreen({ onBack, onSubmit }) {
  const [name, setName] = useState("");
  const [designation, setDesignation] = useState("");
  const [city, setCity] = useState("");

  const canSubmit = name.trim() && designation && city;

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Register" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        <div style={{ fontSize: 12.5, color: SLATE, marginBottom: 20 }}>
          Tell us a bit about yourself to set up your account.
        </div>

        <Field label="Full name">
          <input
            value={name} onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Dr. Anand Kumar"
            style={{
              width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
              fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
            }}
          />
        </Field>

        <Field label="Designation">
          <Select value={designation} onChange={setDesignation} options={DESIGNATIONS} placeholder="Select designation" />
        </Field>

        <Field label="City">
          <Select value={city} onChange={setCity} options={CITIES} placeholder="Select city" />
        </Field>

        <button
          disabled={!canSubmit}
          onClick={() => canSubmit && onSubmit({ name, designation, city })}
          style={{
            width: "100%", marginTop: 8, background: canSubmit ? MAROON : LINE,
            color: canSubmit ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: canSubmit ? "pointer" : "not-allowed",
          }}
        >Register</button>
      </div>
    </div>
  );
}

// ---- Screen 3: create PIN ----
function PinDots({ length, filled }) {
  return (
    <div style={{ display: "flex", gap: 16, justifyContent: "center" }}>
      {Array.from({ length }).map((_, i) => (
        <div key={i} style={{
          width: 16, height: 16, borderRadius: 99,
          background: i < filled ? MAROON : "transparent",
          border: `1.5px solid ${i < filled ? MAROON : LINE}`,
        }} />
      ))}
    </div>
  );
}

function Keypad({ onDigit, onBackspace }) {
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14, width: 240, margin: "0 auto" }}>
      {keys.map((k, i) => {
        if (k === "") return <div key={i} />;
        if (k === "back") {
          return (
            <button key={i} onClick={onBackspace} style={{
              height: 56, borderRadius: 99, border: "none", background: "none",
              fontFamily: sans, fontSize: 13, color: SLATE, cursor: "pointer",
            }}>Delete</button>
          );
        }
        return (
          <button key={i} onClick={() => onDigit(k)} style={{
            height: 56, borderRadius: 99, border: `1px solid ${LINE}`, background: CARD,
            fontFamily: serif, fontSize: 20, color: INK, cursor: "pointer",
          }}>{k}</button>
        );
      })}
    </div>
  );
}

function CreatePinScreen({ onBack, regData, onRegistered }) {
  const [phase, setPhase] = useState("enter"); // enter | confirm | mismatch | saving | success | error
  const [firstPin, setFirstPin] = useState("");
  const [buffer, setBuffer] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const heading = {
    enter: "Create a 4-digit PIN",
    confirm: "Re-enter your PIN to confirm",
    mismatch: "PINs didn't match \u2014 try again",
    saving: "Setting up your account\u2026",
    success: "PIN set \u2713",
    error: "Couldn't create your account",
  }[phase];

  async function submitRegistration(pin) {
    setPhase("saving");
    setErrorMsg("");
    try {
      const data = await apiFetch("/auth/register", {
        method: "POST",
        body: {
          name: regData.name,
          designation: DESIGNATION_MAP[regData.designation],
          city: CITY_MAP[regData.city],
          pin,
        },
      });
      setPhase("success");
      setTimeout(() => onRegistered(data.token, data.staff), 700);
    } catch (err) {
      setErrorMsg(err.message);
      setPhase("error");
    }
  }

  function handleDigit(d) {
    if (phase === "success" || phase === "saving" || buffer.length >= 4) return;
    const next = buffer + d;
    setBuffer(next);
    if (next.length === 4) {
      if (phase === "enter") {
        setTimeout(() => { setFirstPin(next); setBuffer(""); setPhase("confirm"); }, 200);
      } else if (phase === "confirm" || phase === "mismatch" || phase === "error") {
        setTimeout(() => {
          if (next === firstPin) {
            submitRegistration(next);
          } else {
            setBuffer("");
            setPhase("mismatch");
          }
        }, 200);
      }
    }
  }

  function handleBackspace() {
    setBuffer((b) => b.slice(0, -1));
  }

  function startOver() {
    setFirstPin(""); setBuffer(""); setErrorMsg(""); setPhase("enter");
  }

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Create PIN" onBack={onBack} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: sans, gap: 28 }}>
        {phase !== "success" ? (
          <>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 15, color: (phase === "mismatch" || phase === "error") ? MAROON : INK, fontWeight: 600, fontFamily: serif }}>{heading}</div>
              {regData && <div style={{ fontSize: 11.5, color: SLATE, marginTop: 4 }}>{regData.name} \u00b7 {regData.designation}</div>}
            </div>
            {phase === "error" && <ErrorBanner message={errorMsg} />}
            {phase !== "saving" && (
              <>
                <PinDots length={4} filled={buffer.length} />
                <Keypad onDigit={handleDigit} onBackspace={handleBackspace} />
              </>
            )}
            {(phase === "mismatch" || phase === "error") && (
              <button onClick={startOver} style={{ background: "none", border: "none", color: SLATE, fontSize: 12, textDecoration: "underline", cursor: "pointer" }}>
                Start over
              </button>
            )}
          </>
        ) : (
          <div style={{
            display: "flex", flexDirection: "column", alignItems: "center", gap: 14,
            background: GREEN_DIM, border: `1px solid ${GREEN}`, borderRadius: 14, padding: "28px 24px", width: "100%", boxSizing: "border-box",
          }}>
            <div style={{
              width: 46, height: 46, borderRadius: 99, background: GREEN, color: "#fff",
              display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22,
            }}>\u2713</div>
            <div style={{ fontSize: 15, color: INK, fontWeight: 700, fontFamily: serif, textAlign: "center" }}>Account created</div>
            <div style={{ fontSize: 11.5, color: SLATE, textAlign: "center" }}>
              {regData ? `${regData.name} \u00b7 ${regData.designation} \u00b7 ${regData.city}` : ""}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Screen 4: enter existing PIN ----
function EnterPinScreen({ onBack, onLoggedIn }) {
  const [buffer, setBuffer] = useState("");
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  async function handleDigit(d) {
    if (checking || buffer.length >= 4) return;
    const next = buffer + d;
    setBuffer(next);
    if (next.length === 4) {
      setChecking(true);
      setErrorMsg("");
      try {
        const data = await apiFetch("/auth/login", { method: "POST", body: { pin: next } });
        onLoggedIn(data.token, data.staff);
      } catch (err) {
        setErrorMsg(err.message);
        setBuffer("");
        setChecking(false);
      }
    }
  }
  function handleBackspace() {
    setBuffer((b) => b.slice(0, -1));
  }

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Enter PIN" onBack={onBack} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: sans, gap: 28 }}>
        <div style={{ fontSize: 15, color: INK, fontWeight: 600, fontFamily: serif, textAlign: "center" }}>
          {checking ? "Checking\u2026" : "Enter your PIN"}
        </div>
        <ErrorBanner message={errorMsg} />
        <PinDots length={4} filled={buffer.length} />
        <Keypad onDigit={handleDigit} onBackspace={handleBackspace} />
      </div>
    </div>
  );
}

// ---- Screen 5: New patient / Follow-up ----
function VisitTypeScreen({ onBack, onNewPatient, onFollowup, onDashboard, token }) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  async function handleExport() {
    setExporting(true);
    setExportError("");
    try {
      if (MOCK_MODE) {
        await new Promise((r) => setTimeout(r, 400));
        throw new Error("Mock mode: Excel export needs the real backend \u2014 try this again once reconnected.");
      }
      const res = await fetch(API_BASE + "/export/xlsx", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error((data && data.error) || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `liver-department-export-${todayStr()}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Start visit" onBack={onBack} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: sans, gap: 14 }}>
        <div style={{ fontSize: 13, color: SLATE, textAlign: "center", marginBottom: 8 }}>What kind of visit is this?</div>
        <button onClick={onNewPatient} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`,
          borderRadius: 12, padding: "18px 16px", cursor: "pointer",
        }}>
          <span style={{
            width: 40, height: 40, borderRadius: 10, background: MAROON, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, fontFamily: serif, flexShrink: 0,
          }}>+</span>
          <div>
            <div style={{ fontSize: 15, color: INK, fontWeight: 700, fontFamily: serif }}>New patient</div>
            <div style={{ fontSize: 12, color: SLATE, marginTop: 2 }}>First visit \u2014 create a new record</div>
          </div>
        </button>
        <button onClick={onFollowup} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`,
          borderRadius: 12, padding: "18px 16px", cursor: "pointer",
        }}>
          <span style={{
            width: 40, height: 40, borderRadius: 10, background: GREEN, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontFamily: serif, flexShrink: 0,
          }}>\u21bb</span>
          <div>
            <div style={{ fontSize: 15, color: INK, fontWeight: 700, fontFamily: serif }}>Follow-up</div>
            <div style={{ fontSize: 12, color: SLATE, marginTop: 2 }}>Existing patient \u2014 add to their record</div>
          </div>
        </button>

        <button onClick={onDashboard} style={{
          marginTop: 6, background: "none", border: "none", color: INK,
          fontSize: 12.5, fontWeight: 600, cursor: "pointer", textDecoration: "underline",
        }}>Department dashboard</button>

        <button onClick={handleExport} disabled={exporting} style={{
          marginTop: 4, background: "none", border: "none", color: exporting ? SLATE : BLUE,
          fontSize: 12.5, fontWeight: 600, cursor: exporting ? "default" : "pointer",
          textDecoration: "underline",
        }}>
          {exporting ? "Preparing Excel file\u2026" : "Export all data to Excel"}
        </button>
        <ErrorBanner message={exportError} />
      </div>
    </div>
  );
}

// ---- Screen 6: new patient details ----
const SEX_OPTIONS = ["Male", "Female", "Other"];

const RELATIONS = ["Self", "Spouse", "Son", "Daughter", "Parent", "Sibling", "Caregiver", "Other"];

// ---- Screen 6: Patient origin (Marketing Executive logs where the patient is from) ----
const REFERRAL_SOURCES = ["Walk-in", "Doctor Referral", "Marketing Camp/Outreach", "Online Enquiry", "Other"];

function PatientOriginScreen({ onBack, onContinue }) {
  const [town, setTown] = useState("");
  const [source, setSource] = useState("");
  const [referrer, setReferrer] = useState("");

  const canSubmit = town.trim() && source;

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
  };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Patient origin" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        <div style={{ fontSize: 12.5, color: SLATE, marginBottom: 20 }}>
          For the marketing team \u2014 log where this patient is from before creating their record.
        </div>

        <Field label="Patient's town/city">
          <input value={town} onChange={(e) => setTown(e.target.value)} placeholder="e.g. Trichy" style={inputStyle} />
        </Field>

        <Field label="Referral source">
          <Select value={source} onChange={setSource} options={REFERRAL_SOURCES} placeholder="Select source" />
        </Field>

        <Field label="Referring doctor / hospital (optional)">
          <input value={referrer} onChange={(e) => setReferrer(e.target.value)} placeholder="e.g. Dr. Kumar, City Hospital" style={inputStyle} />
        </Field>

        <button
          disabled={!canSubmit}
          onClick={() => canSubmit && onContinue({ town: town.trim(), source, referrer: referrer.trim() })}
          style={{
            width: "100%", marginTop: 8, background: canSubmit ? MAROON : LINE,
            color: canSubmit ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: canSubmit ? "pointer" : "not-allowed",
          }}
        >Continue</button>
      </div>
    </div>
  );
}

function PatientDetailsScreen({ onBack, onSubmit, token, initialTown, referralData }) {
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState("");
  const [town, setTown] = useState(initialTown || "");
  const [phones, setPhones] = useState([{ number: "", contactName: "", relation: "" }]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const canSubmit = name.trim() && age && sex && town.trim() && phones.some((p) => p.number.trim());

  async function handleSave() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      const data = await apiFetch("/patients", {
        method: "POST",
        token,
        body: {
          name: name.trim(),
          age: parseInt(age, 10),
          sex: SEX_MAP[sex],
          town: town.trim(),
          referralSource: referralData ? referralData.source : null,
          referringDoctor: referralData ? referralData.referrer : null,
          phones: phones
            .filter((p) => p.number.trim())
            .map((p) => ({
              number: p.number.trim(),
              contactName: p.contactName || null,
              relation: RELATION_MAP[p.relation] || null,
            })),
        },
      });
      onSubmit(data.patient);
    } catch (err) {
      setErrorMsg(err.message);
      setSaving(false);
    }
  }

  function updatePhone(i, field, val) {
    setPhones((p) => p.map((v, idx) => (idx === i ? { ...v, [field]: val } : v)));
  }
  function addPhone() {
    if (phones.length < 3) setPhones((p) => [...p, { number: "", contactName: "", relation: "" }]);
  }
  function removePhone(i) {
    setPhones((p) => p.filter((_, idx) => idx !== i));
  }

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
  };
  const smallInputStyle = { ...inputStyle, padding: "9px 10px", fontSize: 12.5 };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="New patient" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        <div style={{ fontSize: 12.5, color: SLATE, marginBottom: 20 }}>
          Enter the patient's basic details to create their record.
        </div>

        <Field label="Full name">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Muthu Krishnan" style={inputStyle} />
        </Field>

        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ flex: 1 }}>
            <Field label="Age">
              <input value={age} onChange={(e) => setAge(e.target.value.replace(/[^0-9]/g, ""))} placeholder="e.g. 58" style={inputStyle} />
            </Field>
          </div>
          <div style={{ flex: 1 }}>
            <Field label="Sex">
              <Select value={sex} onChange={setSex} options={SEX_OPTIONS} placeholder="Select" />
            </Field>
          </div>
        </div>

        <Field label="Town / City">
          <input value={town} onChange={(e) => setTown(e.target.value)} placeholder="e.g. Chennai" style={inputStyle} />
        </Field>

        <Field label="Phone numbers">
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {phones.map((p, i) => (
              <div key={i} style={{
                border: `1px solid ${LINE}`, borderRadius: 10, padding: 10, background: CARD,
                display: "flex", flexDirection: "column", gap: 8, position: "relative",
              }}>
                {phones.length > 1 && (
                  <button onClick={() => removePhone(i)} style={{
                    position: "absolute", top: 6, right: 6, background: "none", border: "none",
                    color: SLATE, cursor: "pointer", fontSize: 14, padding: 4,
                  }}>\u2715</button>
                )}
                <div style={{ fontSize: 10.5, color: SLATE, textTransform: "uppercase", letterSpacing: 0.3 }}>
                  {i === 0 ? "Primary number" : `Alternate number ${i + 1}`}
                </div>
                <input
                  value={p.number} onChange={(e) => updatePhone(i, "number", e.target.value.replace(/[^0-9+ ]/g, ""))}
                  placeholder="Phone number" style={inputStyle}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    value={p.contactName} onChange={(e) => updatePhone(i, "contactName", e.target.value)}
                    placeholder="Name of contact" style={{ ...smallInputStyle, flex: 1.2 }}
                  />
                  <div style={{ flex: 1 }}>
                    <Select value={p.relation} onChange={(v) => updatePhone(i, "relation", v)} options={RELATIONS} placeholder="Relation" />
                  </div>
                </div>
              </div>
            ))}
            {phones.length < 3 && (
              <button onClick={addPhone} style={{
                alignSelf: "flex-start", background: "none", border: "none", color: MAROON,
                fontSize: 12.5, fontWeight: 600, cursor: "pointer", padding: "2px 0",
              }}>+ Add another number</button>
            )}
          </div>
        </Field>

        <ErrorBanner message={errorMsg} />

        <button
          disabled={!canSubmit || saving}
          onClick={handleSave}
          style={{
            width: "100%", marginTop: 8, background: (canSubmit && !saving) ? MAROON : LINE,
            color: (canSubmit && !saving) ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: (canSubmit && !saving) ? "pointer" : "not-allowed",
          }}
        >{saving ? "Saving\u2026" : "Save patient"}</button>
      </div>
    </div>
  );
}

// ---- Screen 7: MELD calculator ----
function meldColor(score) {
  if (score >= 20) return MAROON;
  if (score >= 10) return "#B08A2E"; // amber-ish, distinct from green/maroon
  return GREEN;
}

function LabInput({ label, unit, value, onChange, placeholder }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12, color: SLATE, marginBottom: 6, fontFamily: sans }}>
        {label} {unit && <span style={{ color: SLATE }}>({unit})</span>}
      </div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
        placeholder={placeholder}
        style={{
          width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
          fontSize: 13.5, fontFamily: mono, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
        }}
      />
    </div>
  );
}

function Sparkline({ data, color = MAROON, w = 100, h = 32 }) {
  if (data.length < 2) return null;
  const max = Math.max(...data), min = Math.min(...data);
  const range = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / range) * h;
    return `${x},${y}`;
  });
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1].split(",")[0]} cy={pts[pts.length - 1].split(",")[1]} r="3" fill={color} />
    </svg>
  );
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}
function formatDate(d) {
  return new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function MeldCalculatorScreen({ onBack, patient, onContinue, token }) {
  const [date, setDate] = useState(todayStr());
  const [bili, setBili] = useState("");
  const [inr, setInr] = useState("");
  const [creat, setCreat] = useState("");
  const [sodium, setSodium] = useState("");
  const [dialysis, setDialysis] = useState(false);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await apiFetch(`/patients/${patient.id}/meld`, { token });
        if (!cancelled) {
          setEntries(
            data.readings.map((r) => ({
              id: r.id,
              date: r.date.slice(0, 10),
              bili: r.bilirubin,
              inr: r.inr,
              creat: r.creatinine,
              sodium: r.sodium,
              score: r.meldNa ?? r.meld,
            }))
          );
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (patient && patient.id) load();
    else setLoading(false);
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const hasCore = bili && inr && creat;

  let meld = null, meldNa = null;
  if (hasCore) {
    const b = Math.max(parseFloat(bili) || 1.0, 1.0);
    const i = Math.max(parseFloat(inr) || 1.0, 1.0);
    let c = dialysis ? 4.0 : Math.min(Math.max(parseFloat(creat) || 1.0, 1.0), 4.0);

    let raw = 3.78 * Math.log(b) + 11.2 * Math.log(i) + 9.57 * Math.log(c) + 6.43;
    meld = Math.min(Math.max(Math.round(raw), 6), 40);

    if (sodium) {
      let na = Math.min(Math.max(parseFloat(sodium) || 137, 125), 137);
      if (meld > 11) {
        let rawNa = meld + 1.32 * (137 - na) - (0.033 * meld * (137 - na));
        meldNa = Math.min(Math.max(Math.round(rawNa), 6), 40);
      } else {
        meldNa = meld;
      }
    }
  }

  const displayScore = meldNa !== null ? meldNa : meld;

  async function saveReading() {
    if (!hasCore || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      const data = await apiFetch(`/patients/${patient.id}/meld`, {
        method: "POST",
        token,
        body: {
          date,
          bilirubin: parseFloat(bili),
          inr: parseFloat(inr),
          creatinine: parseFloat(creat),
          sodium: sodium ? parseFloat(sodium) : null,
          onDialysis: dialysis,
        },
      });
      const r = data.reading;
      setEntries((prev) => {
        const next = [...prev, {
          id: r.id, date: r.date.slice(0, 10), bili: r.bilirubin, inr: r.inr,
          creat: r.creatinine, sodium: r.sodium, score: r.meldNa ?? r.meld,
        }];
        next.sort((a, b) => a.date.localeCompare(b.date));
        return next;
      });
      setBili(""); setInr(""); setCreat(""); setSodium(""); setDialysis(false);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeEntry(i) {
    const entry = entries[i];
    setEntries((prev) => prev.filter((_, idx) => idx !== i));
    if (entry.id) {
      try {
        await apiFetch(`/patients/${patient.id}/meld/${entry.id}`, { method: "DELETE", token });
      } catch (err) {
        setErrorMsg(err.message);
      }
    }
  }

  const trendData = entries.map((e) => e.score);

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="MELD calculator" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}

        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>Loading history\u2026</div>}

        {entries.length > 0 && (
          <div style={{
            background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: "14px",
            display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18,
          }}>
            <div>
              <div style={{ fontSize: 10, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4 }}>Trend \u00b7 {entries.length} reading{entries.length > 1 ? "s" : ""}</div>
              <div style={{ fontFamily: mono, fontSize: 20, fontWeight: 700, color: meldColor(entries[entries.length - 1].score) }}>
                {entries[entries.length - 1].score}
              </div>
            </div>
            <Sparkline data={trendData} color={meldColor(entries[entries.length - 1].score)} />
          </div>
        )}

        <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, marginBottom: 10, fontFamily: serif }}>
          Add a reading
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 6 }}>Date</div>
          <input
            type="date" value={date} onChange={(e) => setDate(e.target.value)}
            style={{
              width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "10px 12px",
              fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
            }}
          />
        </div>

        <LabInput label="Bilirubin, total" unit="mg/dL" value={bili} onChange={setBili} placeholder="e.g. 2.1" />
        <LabInput label="INR" value={inr} onChange={setInr} placeholder="e.g. 1.4" />
        <LabInput label="Creatinine" unit="mg/dL" value={creat} onChange={setCreat} placeholder="e.g. 1.0" />
        <LabInput label="Sodium (optional, for MELD-Na)" unit="mEq/L" value={sodium} onChange={setSodium} placeholder="e.g. 135" />

        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: INK, marginBottom: 16, cursor: "pointer" }}>
          <input type="checkbox" checked={dialysis} onChange={(e) => setDialysis(e.target.checked)} />
          Dialysis \u2265 2\u00d7 in the past week (sets creatinine to 4.0)
        </label>

        <div style={{
          background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: "18px",
          display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14,
        }}>
          <div>
            <div style={{ fontSize: 10.5, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4 }}>
              {meldNa !== null ? "MELD-Na" : "MELD"}
            </div>
            <div style={{
              fontFamily: mono, fontSize: 34, fontWeight: 700,
              color: displayScore !== null ? meldColor(displayScore) : SLATE,
            }}>
              {displayScore !== null ? displayScore : "\u2013\u2013"}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            {meld !== null && (
              <div style={{ fontSize: 11.5, color: SLATE }}>Base MELD: <b style={{ color: INK }}>{meld}</b></div>
            )}
            <div style={{ fontSize: 10.5, color: SLATE, marginTop: 2 }}>
              {!hasCore ? "Enter bilirubin, INR & creatinine" : "3-month mortality estimate"}
            </div>
          </div>
        </div>

        <button
          disabled={!hasCore || saving}
          onClick={saveReading}
          style={{
            width: "100%", background: (hasCore && !saving) ? MAROON : LINE, color: (hasCore && !saving) ? "#fff" : SLATE,
            border: "none", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700,
            cursor: (hasCore && !saving) ? "pointer" : "not-allowed", marginBottom: 20,
          }}
        >{saving ? "Saving\u2026" : "+ Save this reading"}</button>


        {entries.length > 0 && (
          <>
            <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, marginBottom: 8, fontFamily: serif }}>
              History
            </div>
            <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, overflow: "hidden", background: CARD }}>
              {entries.map((e, i) => (
                <div key={i} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  padding: "10px 12px", borderBottom: i < entries.length - 1 ? `1px solid ${LINE}` : "none",
                }}>
                  <div>
                    <div style={{ fontSize: 12.5, color: INK, fontWeight: 600 }}>{formatDate(e.date)}</div>
                    <div style={{ fontSize: 10.5, color: SLATE, marginTop: 1 }}>
                      Bili {e.bili} \u00b7 INR {e.inr} \u00b7 Cr {e.creat}{e.sodium ? ` \u00b7 Na ${e.sodium}` : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: meldColor(e.score) }}>{e.score}</span>
                    <button onClick={() => removeEntry(i)} style={{ background: "none", border: "none", color: SLATE, cursor: "pointer", fontSize: 13 }}>\u2715</button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        <button
          onClick={onContinue}
          style={{
            width: "100%", marginTop: 20, background: "none", color: MAROON,
            border: `1.5px solid ${MAROON}`, borderRadius: 10, padding: "12px",
            fontSize: 13.5, fontWeight: 700, cursor: "pointer",
          }}
        >Continue to Child-Pugh score</button>
      </div>
    </div>
  );
}

// ---- Screen 8: Child-Pugh score ----
function cpColor(cls) {
  if (cls === "C") return MAROON;
  if (cls === "B") return "#B08A2E";
  return GREEN;
}

function bilirubinPoints(v) { return v < 2 ? 1 : v <= 3 ? 2 : 3; }
function albuminPoints(v) { return v > 3.5 ? 1 : v >= 2.8 ? 2 : 3; }
function inrPoints(v) { return v < 1.7 ? 1 : v <= 2.3 ? 2 : 3; }

const ASCITES_OPTIONS = [
  { label: "None", points: 1 },
  { label: "Mild / Controlled", points: 2 },
  { label: "Moderate\u2013Severe / Refractory", points: 3 },
];
const ENCEPH_OPTIONS = [
  { label: "None", points: 1 },
  { label: "Grade I\u2013II", points: 2 },
  { label: "Grade III\u2013IV", points: 3 },
];

function SegmentedChoice({ label, options, value, onChange }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 12, color: SLATE, marginBottom: 6, fontFamily: sans }}>{label}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {options.map((o) => {
          const active = value === o.points;
          return (
            <button key={o.label} onClick={() => onChange(o.points)} style={{
              display: "flex", justifyContent: "space-between", alignItems: "center",
              textAlign: "left", padding: "10px 12px", borderRadius: 10, cursor: "pointer",
              border: `1.5px solid ${active ? MAROON : LINE}`, background: active ? MAROON_DIM : CARD,
              fontSize: 12.5, color: INK, fontFamily: sans,
            }}>
              {o.label}
              <span style={{
                fontFamily: mono, fontSize: 11, color: active ? MAROON : SLATE, fontWeight: 700,
                border: `1px solid ${active ? MAROON : LINE}`, borderRadius: 20, padding: "1px 7px",
              }}>{o.points} pt</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ChildPughScreen({ onBack, patient, token, onContinue }) {
  const [date, setDate] = useState(todayStr());
  const [bili, setBili] = useState("");
  const [alb, setAlb] = useState("");
  const [inr, setInr] = useState("");
  const [ascites, setAscites] = useState(null);
  const [enceph, setEnceph] = useState(null);
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await apiFetch(`/patients/${patient.id}/child-pugh`, { token });
        if (!cancelled) {
          setEntries(
            data.readings.map((r) => ({
              id: r.id,
              date: r.date.slice(0, 10),
              bili: r.bilirubin,
              alb: r.albumin,
              inr: r.inr,
              total: r.totalScore,
              cls: r.scoreClass,
            }))
          );
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (patient && patient.id) load();
    else setLoading(false);
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const hasCore = bili && alb && inr && ascites !== null && enceph !== null;

  let total = null, cls = null;
  if (hasCore) {
    total = bilirubinPoints(parseFloat(bili)) + albuminPoints(parseFloat(alb)) + inrPoints(parseFloat(inr)) + ascites + enceph;
    cls = total <= 6 ? "A" : total <= 9 ? "B" : "C";
  }

  async function saveReading() {
    if (!hasCore || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      const data = await apiFetch(`/patients/${patient.id}/child-pugh`, {
        method: "POST",
        token,
        body: {
          date,
          bilirubin: parseFloat(bili),
          albumin: parseFloat(alb),
          inr: parseFloat(inr),
          ascitesPoints: ascites,
          encephPoints: enceph,
        },
      });
      const r = data.reading;
      setEntries((prev) => {
        const next = [...prev, {
          id: r.id, date: r.date.slice(0, 10), bili: r.bilirubin, alb: r.albumin,
          inr: r.inr, total: r.totalScore, cls: r.scoreClass,
        }];
        next.sort((a, b) => a.date.localeCompare(b.date));
        return next;
      });
      setBili(""); setAlb(""); setInr(""); setAscites(null); setEnceph(null);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeEntry(i) {
    const entry = entries[i];
    setEntries((prev) => prev.filter((_, idx) => idx !== i));
    if (entry.id) {
      try {
        await apiFetch(`/patients/${patient.id}/child-pugh/${entry.id}`, { method: "DELETE", token });
      } catch (err) {
        setErrorMsg(err.message);
      }
    }
  }

  const trendData = entries.map((e) => e.total);

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Child-Pugh score" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}

        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>Loading history\u2026</div>}

        {entries.length > 0 && (
          <div style={{
            background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: "14px",
            display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18,
          }}>
            <div>
              <div style={{ fontSize: 10, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4 }}>Trend \u00b7 {entries.length} reading{entries.length > 1 ? "s" : ""}</div>
              <div style={{ fontFamily: mono, fontSize: 20, fontWeight: 700, color: cpColor(entries[entries.length - 1].cls) }}>
                {entries[entries.length - 1].total} \u00b7 Class {entries[entries.length - 1].cls}
              </div>
            </div>
            <Sparkline data={trendData} color={cpColor(entries[entries.length - 1].cls)} />
          </div>
        )}

        <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, marginBottom: 10, fontFamily: serif }}>
          Add a reading
        </div>

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 6 }}>Date</div>
          <input
            type="date" value={date} onChange={(e) => setDate(e.target.value)}
            style={{
              width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "10px 12px",
              fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
            }}
          />
        </div>

        <LabInput label="Bilirubin, total" unit="mg/dL" value={bili} onChange={setBili} placeholder="e.g. 2.1" />
        <LabInput label="Albumin" unit="g/dL" value={alb} onChange={setAlb} placeholder="e.g. 3.0" />
        <LabInput label="INR" value={inr} onChange={setInr} placeholder="e.g. 1.4" />

        <SegmentedChoice label="Ascites" options={ASCITES_OPTIONS} value={ascites} onChange={setAscites} />
        <SegmentedChoice label="Hepatic encephalopathy" options={ENCEPH_OPTIONS} value={enceph} onChange={setEnceph} />

        <div style={{
          background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: "18px",
          display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14,
        }}>
          <div>
            <div style={{ fontSize: 10.5, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4 }}>Child-Pugh</div>
            <div style={{
              fontFamily: mono, fontSize: 34, fontWeight: 700,
              color: cls !== null ? cpColor(cls) : SLATE,
            }}>
              {total !== null ? total : "\u2013\u2013"} {cls !== null && <span style={{ fontSize: 20 }}>({cls})</span>}
            </div>
          </div>
          <div style={{ textAlign: "right", fontSize: 10.5, color: SLATE, maxWidth: 110 }}>
            {!hasCore ? "Complete all 5 fields" : "A: 5\u20136 \u00b7 B: 7\u20139 \u00b7 C: 10\u201315"}
          </div>
        </div>

        <button
          disabled={!hasCore || saving}
          onClick={saveReading}
          style={{
            width: "100%", background: (hasCore && !saving) ? MAROON : LINE, color: (hasCore && !saving) ? "#fff" : SLATE,
            border: "none", borderRadius: 10, padding: "12px", fontSize: 13.5, fontWeight: 700,
            cursor: (hasCore && !saving) ? "pointer" : "not-allowed", marginBottom: 20,
          }}
        >{saving ? "Saving\u2026" : "+ Save this reading"}</button>

        {entries.length > 0 && (
          <>
            <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, marginBottom: 8, fontFamily: serif }}>
              History
            </div>
            <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, overflow: "hidden", background: CARD }}>
              {entries.map((e, i) => (
                <div key={i} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  padding: "10px 12px", borderBottom: i < entries.length - 1 ? `1px solid ${LINE}` : "none",
                }}>
                  <div>
                    <div style={{ fontSize: 12.5, color: INK, fontWeight: 600 }}>{formatDate(e.date)}</div>
                    <div style={{ fontSize: 10.5, color: SLATE, marginTop: 1 }}>
                      Bili {e.bili} \u00b7 Alb {e.alb} \u00b7 INR {e.inr}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: cpColor(e.cls) }}>{e.total} ({e.cls})</span>
                    <button onClick={() => removeEntry(i)} style={{ background: "none", border: "none", color: SLATE, cursor: "pointer", fontSize: 13 }}>\u2715</button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        <button
          onClick={onContinue}
          style={{
            width: "100%", marginTop: 20, background: "none", color: MAROON,
            border: `1.5px solid ${MAROON}`, borderRadius: 10, padding: "12px",
            fontSize: 13.5, fontWeight: 700, cursor: "pointer",
          }}
        >Continue to etiology</button>
      </div>
    </div>
  );
}

// ---- Screen 10: Etiology (Consultant) ----
const ETIOLOGIES = [
  "Hepatitis B", "Hepatitis C", "Alcohol-related", "NAFLD/NASH",
  "Autoimmune Hepatitis", "Primary Biliary Cholangitis", "Primary Sclerosing Cholangitis",
  "Wilson's Disease", "Hemochromatosis", "Cryptogenic", "Other",
];

const ETIOLOGY_FIELDS = {
  "Hepatitis B": [
    { key: "hbsAg", label: "HBsAg status", type: "select", options: ["Positive", "Negative"] },
    { key: "hbvDna", label: "HBV DNA (IU/mL)", type: "text" },
    { key: "onAntiviral", label: "On antiviral therapy", type: "select", options: ["Yes", "No"] },
  ],
  "Hepatitis C": [
    { key: "hcvRna", label: "HCV RNA (IU/mL)", type: "text" },
    { key: "genotype", label: "Genotype", type: "text" },
    { key: "treatmentStatus", label: "Treatment status", type: "select", options: ["Untreated", "On treatment", "SVR achieved"] },
  ],
  "Alcohol-related": [
    { key: "duration", label: "Duration of use (years)", type: "text" },
    { key: "quantity", label: "Quantity (units/week)", type: "text" },
    { key: "abstinence", label: "Current abstinence", type: "select", options: ["Yes", "No"] },
  ],
  "NAFLD/NASH": [
    { key: "bmi", label: "BMI", type: "text" },
    { key: "diabetes", label: "Diabetes", type: "select", options: ["Yes", "No"] },
    { key: "dyslipidemia", label: "Dyslipidemia", type: "select", options: ["Yes", "No"] },
  ],
  "Autoimmune Hepatitis": [
    { key: "ana", label: "ANA titer", type: "text" },
    { key: "asma", label: "ASMA titer", type: "text" },
    { key: "igg", label: "IgG level (g/L)", type: "text" },
  ],
  "Primary Biliary Cholangitis": [
    { key: "ama", label: "AMA status", type: "select", options: ["Positive", "Negative"] },
    { key: "alp", label: "ALP (U/L)", type: "text" },
  ],
  "Primary Sclerosing Cholangitis": [
    { key: "mrcp", label: "MRCP findings", type: "text" },
    { key: "ibd", label: "Associated IBD", type: "select", options: ["Yes", "No"] },
  ],
  "Wilson's Disease": [
    { key: "ceruloplasmin", label: "Ceruloplasmin (mg/dL)", type: "text" },
    { key: "urinaryCopper", label: "24hr urinary copper (\u00b5g)", type: "text" },
    { key: "kfRing", label: "Kayser-Fleischer ring", type: "select", options: ["Present", "Absent"] },
  ],
  "Hemochromatosis": [
    { key: "ferritin", label: "Ferritin (ng/mL)", type: "text" },
    { key: "transferrinSat", label: "Transferrin saturation (%)", type: "text" },
    { key: "hfeMutation", label: "HFE mutation", type: "select", options: ["Positive", "Negative", "Not tested"] },
  ],
  "Cryptogenic": [],
  "Other": [],
};

function EtiologyScreen({ onBack, patient, onContinue, token }) {
  const [etiology, setEtiology] = useState("");
  const [supportInfo, setSupportInfo] = useState({});
  const [notes, setNotes] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!patient || !patient.id) { setLoading(false); return; }
      try {
        const data = await apiFetch(`/patients/${patient.id}/etiology`, { token });
        const latest = (data.entries || [])[0];
        if (!cancelled && latest) {
          setEtiology(latest.etiology);
          setSupportInfo(latest.supportInfo || {});
          setNotes(latest.notes || "");
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const fields = ETIOLOGY_FIELDS[etiology] || [];
  const canSubmit = !!etiology;

  function updateField(key, val) {
    setSupportInfo((prev) => ({ ...prev, [key]: val }));
  }

  function handleEtiologyChange(val) {
    setEtiology(val);
    setSupportInfo({});
    setSaved(false);
  }

  async function handleSave() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      await apiFetch(`/patients/${patient.id}/etiology`, {
        method: "POST", token, body: { etiology, supportInfo, notes },
      });
      setSaved(true);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
  };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Etiology" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}

        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>Loading\u2026</div>}

        <Field label="Etiology">
          <Select value={etiology} onChange={handleEtiologyChange} options={ETIOLOGIES} placeholder="Select etiology" />
        </Field>

        {fields.length > 0 && (
          <div style={{
            border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginTop: 4, marginBottom: 16, background: CARD,
          }}>
            <div style={{ fontSize: 11, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 10 }}>
              Supporting information
            </div>
            {fields.map((f) => (
              <Field key={f.key} label={f.label}>
                {f.type === "select" ? (
                  <Select
                    value={supportInfo[f.key] || ""}
                    onChange={(v) => updateField(f.key, v)}
                    options={f.options}
                    placeholder="Select"
                  />
                ) : (
                  <input
                    value={supportInfo[f.key] || ""}
                    onChange={(e) => updateField(f.key, e.target.value)}
                    placeholder={f.label}
                    style={inputStyle}
                  />
                )}
              </Field>
            ))}
          </div>
        )}

        {etiology && fields.length === 0 && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            No additional supporting fields for this etiology \u2014 add details in notes if needed.
          </div>
        )}

        <Field label="Notes (optional)">
          <textarea
            value={notes} onChange={(e) => setNotes(e.target.value)} rows={4}
            placeholder="Any additional clinical context..."
            style={{ ...inputStyle, resize: "none" }}
          />
        </Field>

        <button
          disabled={!canSubmit || saving}
          onClick={handleSave}
          style={{
            width: "100%", marginTop: 8, background: (canSubmit && !saving) ? MAROON : LINE,
            color: (canSubmit && !saving) ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: (canSubmit && !saving) ? "pointer" : "not-allowed",
          }}
        >{saving ? "Saving\u2026" : saved ? "Saved \u2713" : "Save etiology"}</button>

        {saved && (
          <div style={{
            marginTop: 16, background: GREEN_DIM, border: `1px solid ${GREEN}`, borderRadius: 10,
            padding: "12px 14px", fontSize: 12.5, color: INK,
          }}>
            <b>{etiology}</b>{notes ? ` \u2014 ${notes}` : ""}
          </div>
        )}

        <button
          onClick={onContinue}
          style={{
            width: "100%", marginTop: 20, background: "none", color: MAROON,
            border: `1.5px solid ${MAROON}`, borderRadius: 10, padding: "12px",
            fontSize: 13.5, fontWeight: 700, cursor: "pointer",
          }}
        >Continue to disease status</button>
      </div>
    </div>
  );
}

// ---- Screen 11: Compensated / Decompensated status ----
const DECOMPENSATION_EVENTS = [
  "Ascites",
  "Hepatic Encephalopathy",
  "Variceal Hemorrhage / GI Bleed",
  "Spontaneous Bacterial Peritonitis (SBP)",
  "Hepatorenal Syndrome",
  "Jaundice",
];

const DECOMPENSATION_DETAIL_FIELDS = {
  "Ascites": [
    { key: "grade", label: "Grade", type: "select", options: ["Grade 1 (mild)", "Grade 2 (moderate)", "Grade 3 (tense)"] },
    { key: "diuretics", label: "On diuretics", type: "select", options: ["Yes", "No"] },
    { key: "refractory", label: "Refractory ascites", type: "select", options: ["Yes", "No"] },
  ],
  "Hepatic Encephalopathy": [
    { key: "grade", label: "West Haven grade", type: "select", options: ["Grade 1", "Grade 2", "Grade 3", "Grade 4"] },
    { key: "precipitant", label: "Precipitating factor", type: "text" },
  ],
  "Variceal Hemorrhage / GI Bleed": [
    { key: "bleedDate", label: "Date of bleed", type: "date" },
    { key: "bandingDone", label: "Banding done", type: "select", options: ["Yes", "No"] },
    { key: "unitsTransfused", label: "Units transfused", type: "text" },
  ],
  "Spontaneous Bacterial Peritonitis (SBP)": [
    { key: "cultureStatus", label: "Ascitic fluid culture", type: "select", options: ["Positive", "Negative", "Not sent"] },
    { key: "antibiotic", label: "Antibiotic given", type: "text" },
  ],
  "Hepatorenal Syndrome": [
    { key: "type", label: "Type", type: "select", options: ["Type 1 (acute)", "Type 2 (chronic)"] },
    { key: "creatinineAtDx", label: "Creatinine at diagnosis (mg/dL)", type: "text" },
  ],
  "Jaundice": [
    { key: "peakBilirubin", label: "Peak bilirubin (mg/dL)", type: "text" },
  ],
};

function CheckboxRow({ label, checked, onChange }) {
  return (
    <button onClick={() => onChange(!checked)} style={{
      display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left",
      background: checked ? MAROON_DIM : CARD, border: `1.5px solid ${checked ? MAROON : LINE}`,
      borderRadius: 10, padding: "12px 14px", cursor: "pointer",
    }}>
      <span style={{
        width: 18, height: 18, borderRadius: 5, flexShrink: 0,
        border: `1.5px solid ${checked ? MAROON : LINE}`, background: checked ? MAROON : "transparent",
        display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 12,
      }}>{checked ? "\u2713" : ""}</span>
      <span style={{ fontSize: 13, color: INK, fontFamily: sans }}>{label}</span>
    </button>
  );
}

function EventDetailPanel({ event, details, onChange }) {
  const fields = DECOMPENSATION_DETAIL_FIELDS[event] || [];
  if (fields.length === 0) return null;
  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "9px 11px",
    fontSize: 12.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: PAPER, color: INK,
  };
  return (
    <div style={{
      border: `1px solid ${LINE}`, borderTop: "none", borderRadius: "0 0 10px 10px",
      padding: "12px 14px 4px", marginTop: -8, marginBottom: 10, background: CARD,
    }}>
      {fields.map((f) => (
        <Field key={f.key} label={f.label}>
          {f.type === "select" ? (
            <Select
              value={details[f.key] || ""}
              onChange={(v) => onChange(f.key, v)}
              options={f.options}
              placeholder="Select"
            />
          ) : (
            <input
              type={f.type === "date" ? "date" : "text"}
              value={details[f.key] || ""}
              onChange={(e) => onChange(f.key, e.target.value)}
              placeholder={f.type === "date" ? undefined : f.label}
              style={inputStyle}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

function DiseaseStatusScreen({ onBack, patient, onViewSummary, token }) {
  const [status, setStatus] = useState(null); // "compensated" | "decompensated"
  const [events, setEvents] = useState([]);
  const [eventDetails, setEventDetails] = useState({}); // { [eventName]: { fieldKey: value } }
  const [onsetDate, setOnsetDate] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!patient || !patient.id) { setLoading(false); return; }
      try {
        const data = await apiFetch(`/patients/${patient.id}/disease-status`, { token });
        const latest = (data.entries || [])[0];
        if (!cancelled && latest) {
          setStatus(latest.status);
          setEvents(latest.events || []);
          setEventDetails(latest.eventDetails || {});
          setOnsetDate(latest.onsetDate ? latest.onsetDate.slice(0, 10) : "");
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const canSubmit = status === "compensated" || (status === "decompensated" && events.length > 0);

  function toggleEvent(event) {
    setEvents((prev) => {
      if (prev.includes(event)) {
        setEventDetails((d) => { const next = { ...d }; delete next[event]; return next; });
        return prev.filter((e) => e !== event);
      }
      return [...prev, event];
    });
    setSaved(false);
  }

  function updateEventDetail(event, key, value) {
    setEventDetails((prev) => ({ ...prev, [event]: { ...(prev[event] || {}), [key]: value } }));
    setSaved(false);
  }

  function selectStatus(s) {
    setStatus(s);
    setSaved(false);
    if (s === "compensated") { setEvents([]); setEventDetails({}); setOnsetDate(""); }
  }

  async function handleSave() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      await apiFetch(`/patients/${patient.id}/disease-status`, {
        method: "POST", token, body: { status, events, eventDetails, onsetDate: onsetDate || null },
      });
      setSaved(true);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
  };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Disease status" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}

        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>Loading\u2026</div>}

        <div style={{ fontSize: 12, color: SLATE, marginBottom: 10 }}>Is the disease compensated or decompensated?</div>

        <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
          <button onClick={() => selectStatus("compensated")} style={{
            flex: 1, padding: "16px 10px", borderRadius: 12, cursor: "pointer", textAlign: "center",
            border: `1.5px solid ${status === "compensated" ? GREEN : LINE}`,
            background: status === "compensated" ? GREEN_DIM : CARD,
          }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: INK, fontFamily: serif }}>Compensated</div>
            <div style={{ fontSize: 11, color: SLATE, marginTop: 3 }}>No decompensating events</div>
          </button>
          <button onClick={() => selectStatus("decompensated")} style={{
            flex: 1, padding: "16px 10px", borderRadius: 12, cursor: "pointer", textAlign: "center",
            border: `1.5px solid ${status === "decompensated" ? MAROON : LINE}`,
            background: status === "decompensated" ? MAROON_DIM : CARD,
          }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: INK, fontFamily: serif }}>Decompensated</div>
            <div style={{ fontSize: 11, color: SLATE, marginTop: 3 }}>One or more events present</div>
          </button>
        </div>

        {status === "decompensated" && (
          <>
            <div style={{ fontSize: 11, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>
              Select all that apply \u2014 tap to add details
            </div>
            {DECOMPENSATION_EVENTS.map((event) => {
              const checked = events.includes(event);
              return (
                <div key={event} style={{ marginBottom: 10 }}>
                  <CheckboxRow label={event} checked={checked} onChange={() => toggleEvent(event)} />
                  {checked && (
                    <EventDetailPanel
                      event={event}
                      details={eventDetails[event] || {}}
                      onChange={(key, val) => updateEventDetail(event, key, val)}
                    />
                  )}
                </div>
              );
            })}

            <div style={{ marginTop: 10 }}>
              <Field label="Date of first decompensation (optional)">
                <input type="date" value={onsetDate} onChange={(e) => setOnsetDate(e.target.value)} style={inputStyle} />
              </Field>
            </div>
          </>
        )}

        <button
          disabled={!canSubmit || saving}
          onClick={handleSave}
          style={{
            width: "100%", marginTop: 8, background: (canSubmit && !saving) ? MAROON : LINE,
            color: (canSubmit && !saving) ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: (canSubmit && !saving) ? "pointer" : "not-allowed",
          }}
        >{saving ? "Saving\u2026" : saved ? "Saved \u2713" : "Save disease status"}</button>

        {saved && (
          <div style={{
            marginTop: 16, background: GREEN_DIM, border: `1px solid ${GREEN}`, borderRadius: 10,
            padding: "12px 14px", fontSize: 12.5, color: INK,
          }}>
            <b>{status === "compensated" ? "Compensated" : "Decompensated"}</b>
            {status === "decompensated" && events.length > 0 && (
              <div style={{ marginTop: 4 }}>{events.join(", ")}</div>
            )}
            {onsetDate && <div style={{ marginTop: 2, color: SLATE }}>Since {formatDate(onsetDate)}</div>}
          </div>
        )}

        {saved && onViewSummary && (
          <button onClick={onViewSummary} style={{
            width: "100%", marginTop: 12, background: "none", color: MAROON,
            border: `1.5px solid ${MAROON}`, borderRadius: 10, padding: "12px",
            fontSize: 13.5, fontWeight: 700, cursor: "pointer",
          }}>View patient summary</button>
        )}
      </div>
    </div>
  );
}

// ---- Screen 12: DDLT registration (Coordinator, reached via Screen 5's Follow-up) ----
function DDLTRegistrationScreen({ onBack, patient, token }) {
  const [registered, setRegistered] = useState(null); // "yes" | "no"
  const [center, setCenter] = useState("");
  const [waitlistNumber, setWaitlistNumber] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!patient || !patient.id) { setLoading(false); return; }
      try {
        const data = await apiFetch(`/patients/${patient.id}/ddlt`, { token });
        const latest = (data.entries || [])[0];
        if (!cancelled && latest) {
          setRegistered(latest.registered);
          setCenter(latest.center || "");
          setWaitlistNumber(latest.waitlistNumber || "");
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const canSubmit = registered === "no" || (registered === "yes" && center.trim() && waitlistNumber.trim());

  function selectRegistered(v) {
    setRegistered(v);
    setSaved(false);
    if (v === "no") { setCenter(""); setWaitlistNumber(""); }
  }

  async function handleSave() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      await apiFetch(`/patients/${patient.id}/ddlt`, {
        method: "POST", token, body: { registered, center, waitlistNumber },
      });
      setSaved(true);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
  };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="DDLT registration" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 12 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}
        <div style={{ fontSize: 12.5, color: SLATE, marginBottom: 20 }}>
          For the coordinator \u2014 log this patient's deceased donor liver transplant (DDLT) registration status.
        </div>

        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>Loading\u2026</div>}

        <div style={{ fontSize: 12, color: SLATE, marginBottom: 10 }}>Is the patient registered for DDLT?</div>
        <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
          <button onClick={() => selectRegistered("yes")} style={{
            flex: 1, padding: "14px 10px", borderRadius: 12, cursor: "pointer", textAlign: "center",
            border: `1.5px solid ${registered === "yes" ? GREEN : LINE}`,
            background: registered === "yes" ? GREEN_DIM : CARD,
          }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: INK, fontFamily: serif }}>Yes</div>
          </button>
          <button onClick={() => selectRegistered("no")} style={{
            flex: 1, padding: "14px 10px", borderRadius: 12, cursor: "pointer", textAlign: "center",
            border: `1.5px solid ${registered === "no" ? MAROON : LINE}`,
            background: registered === "no" ? MAROON_DIM : CARD,
          }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: INK, fontFamily: serif }}>No</div>
          </button>
        </div>

        {registered === "yes" && (
          <>
            <Field label="Registered at">
              <input value={center} onChange={(e) => setCenter(e.target.value)} placeholder="e.g. GEM Institute of Hepatology" style={inputStyle} />
            </Field>
            <Field label="Waiting list number">
              <input value={waitlistNumber} onChange={(e) => setWaitlistNumber(e.target.value.replace(/[^0-9]/g, ""))} placeholder="e.g. 214" style={inputStyle} />
            </Field>
          </>
        )}

        <button
          disabled={!canSubmit || saving}
          onClick={handleSave}
          style={{
            width: "100%", marginTop: 8, background: (canSubmit && !saving) ? MAROON : LINE,
            color: (canSubmit && !saving) ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: (canSubmit && !saving) ? "pointer" : "not-allowed",
          }}
        >{saving ? "Saving\u2026" : saved ? "Saved \u2713" : "Save DDLT status"}</button>

        {saved && (
          <div style={{
            marginTop: 16, background: GREEN_DIM, border: `1px solid ${GREEN}`, borderRadius: 10,
            padding: "12px 14px", fontSize: 12.5, color: INK,
          }}>
            {registered === "yes" ? (
              <>Registered at <b>{center}</b> \u00b7 Waitlist #{waitlistNumber}</>
            ) : (
              <>Not registered for DDLT</>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Screen 13: Encounter location (Registrar) ----
function EncounterLocationScreen({ onBack, onContinue, patient }) {
  const [location, setLocation] = useState(null); // "opdip" | "endoscopy"

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Encounter location" onBack={onBack} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: 24, fontFamily: sans, gap: 14 }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 4 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}
        <div style={{ fontSize: 13, color: SLATE, marginBottom: 4 }}>Where are you encountering this patient?</div>

        <button onClick={() => setLocation("opdip")} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: location === "opdip" ? GREEN_DIM : CARD, border: `1.5px solid ${location === "opdip" ? GREEN : LINE}`,
          borderRadius: 12, padding: "18px 16px", cursor: "pointer",
        }}>
          <span style={{
            width: 40, height: 40, borderRadius: 10, background: GREEN, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontFamily: serif, flexShrink: 0,
          }}>OP</span>
          <div>
            <div style={{ fontSize: 15, color: INK, fontWeight: 700, fontFamily: serif }}>OPD / IP</div>
            <div style={{ fontSize: 12, color: SLATE, marginTop: 2 }}>Outpatient or inpatient ward encounter</div>
          </div>
        </button>

        <button onClick={() => setLocation("endoscopy")} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: location === "endoscopy" ? MAROON_DIM : CARD, border: `1.5px solid ${location === "endoscopy" ? MAROON : LINE}`,
          borderRadius: 12, padding: "18px 16px", cursor: "pointer",
        }}>
          <span style={{
            width: 40, height: 40, borderRadius: 10, background: MAROON, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontFamily: serif, flexShrink: 0,
          }}>EN</span>
          <div>
            <div style={{ fontSize: 15, color: INK, fontWeight: 700, fontFamily: serif }}>Endoscopy Suite</div>
            <div style={{ fontSize: 12, color: SLATE, marginTop: 2 }}>Log endoscopy findings before scoring</div>
          </div>
        </button>

        <button
          disabled={!location}
          onClick={() => location && onContinue(location)}
          style={{
            width: "100%", marginTop: 8, background: location ? MAROON : LINE,
            color: location ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: location ? "pointer" : "not-allowed",
          }}
        >Continue</button>
      </div>
    </div>
  );
}

// ---- Screen 14: Endoscopy findings (only if Endoscopy Suite selected) ----
const VARICES_GRADES = ["None", "Grade I", "Grade II", "Grade III"];
const GASTRIC_VARICES = ["None", "GOV1", "GOV2", "IGV1", "IGV2"];
const PHG_OPTIONS = ["None", "Mild", "Severe"];
const INTERVENTIONS = ["None", "Band ligation", "Sclerotherapy", "Glue injection", "Other"];

function EndoscopyFindingsScreen({ onBack, onContinue, patient, token }) {
  const [varices, setVarices] = useState("");
  const [redSigns, setRedSigns] = useState("");
  const [gastricVarices, setGastricVarices] = useState("");
  const [phg, setPhg] = useState("");
  const [intervention, setIntervention] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const canSubmit = varices && gastricVarices && phg;

  async function handleSaveAndContinue() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      await apiFetch(`/patients/${patient.id}/endoscopy`, {
        method: "POST", token,
        body: { varices, redSigns, gastricVarices, phg, intervention, notes },
      });
      onContinue();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK, resize: "none",
  };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Endoscopy findings" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}

        <ErrorBanner message={errorMsg} />

        <Field label="Esophageal varices">
          <Select value={varices} onChange={setVarices} options={VARICES_GRADES} placeholder="Select grade" />
        </Field>

        <Field label="Red color signs">
          <Select value={redSigns} onChange={setRedSigns} options={["Yes", "No"]} placeholder="Select" />
        </Field>

        <Field label="Gastric varices">
          <Select value={gastricVarices} onChange={setGastricVarices} options={GASTRIC_VARICES} placeholder="Select" />
        </Field>

        <Field label="Portal hypertensive gastropathy">
          <Select value={phg} onChange={setPhg} options={PHG_OPTIONS} placeholder="Select" />
        </Field>

        <Field label="Intervention performed">
          <Select value={intervention} onChange={setIntervention} options={INTERVENTIONS} placeholder="Select" />
        </Field>

        <Field label="Notes (optional)">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} placeholder="Any additional endoscopic findings..." style={inputStyle} />
        </Field>

        <button
          disabled={!canSubmit || saving}
          onClick={handleSaveAndContinue}
          style={{
            width: "100%", marginTop: 8, background: (canSubmit && !saving) ? MAROON : LINE,
            color: (canSubmit && !saving) ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: (canSubmit && !saving) ? "pointer" : "not-allowed",
          }}
        >{saving ? "Saving\u2026" : "Save & continue to scoring"}</button>
      </div>
    </div>
  );
}

// ---- Screen 15: Search / select an existing patient (Follow-up) ----
function scoreColor(score) {
  if (score >= 20) return MAROON;
  if (score >= 10) return "#B08A2E";
  return GREEN;
}

function PatientSearchScreen({ onBack, onSelect, token }) {
  const [query, setQuery] = useState("");
  const [sexFilter, setSexFilter] = useState("All");
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await apiFetch("/patients", { token });
        if (!cancelled) setPatients(data.patients || []);
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  function matchesQuery(p, q) {
    if (!q) return true;
    const needle = q.toLowerCase().replace(/\s+/g, "");
    const nameMatch = p.name.toLowerCase().includes(q.toLowerCase());
    const townMatch = (p.town || "").toLowerCase().includes(q.toLowerCase());
    const phoneMatch = (p.phones || []).some((ph) =>
      (ph.number || "").replace(/\s+/g, "").includes(needle) ||
      (ph.contactName || "").toLowerCase().includes(q.toLowerCase())
    );
    return nameMatch || townMatch || phoneMatch;
  }

  const filtered = patients.filter((p) =>
    matchesQuery(p, query) && (sexFilter === "All" || p.sex === sexFilter.toUpperCase())
  );

  function latestScore(p) {
    const melds = p.meldReadings || [];
    if (melds.length === 0) return null;
    const last = melds[melds.length - 1];
    return last.meldNa ?? last.meld;
  }

  function primaryPhone(p) {
    const phones = p.phones || [];
    return phones.length > 0 ? phones[0].number : null;
  }

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Find patient" onBack={onBack} />
      <div style={{ padding: "12px 16px 4px", fontFamily: sans }}>
        <div style={{
          display: "flex", alignItems: "center", gap: 8, background: CARD,
          border: `1px solid ${LINE}`, borderRadius: 10, padding: "9px 12px",
        }}>
          <Search size={16} color={SLATE} />
          <input
            value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, town, or phone number"
            style={{ border: "none", outline: "none", fontSize: 13.5, flex: 1, background: "transparent", color: INK }}
          />
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
          {["All", "Male", "Female", "Other"].map((s) => (
            <button key={s} onClick={() => setSexFilter(s)} style={{
              padding: "6px 12px", borderRadius: 20, cursor: "pointer",
              border: `1px solid ${sexFilter === s ? MAROON : LINE}`,
              background: sexFilter === s ? MAROON : CARD,
              color: sexFilter === s ? "#fff" : SLATE,
              fontSize: 11.5, fontWeight: 600,
            }}>{s}</button>
          ))}
        </div>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "10px 16px 16px" }}>
        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, textAlign: "center", marginTop: 20 }}>Loading patients\u2026</div>}
        {!loading && filtered.length === 0 && (
          <div style={{ fontSize: 12.5, color: SLATE, textAlign: "center", marginTop: 30, fontFamily: sans }}>
            {patients.length === 0 ? "No patients registered yet." : "No patients match your search."}
          </div>
        )}
        {filtered.map((p) => {
          const score = latestScore(p);
          const phone = primaryPhone(p);
          return (
            <button key={p.id} onClick={() => onSelect(p)} style={{
              width: "100%", textAlign: "left", background: CARD, border: `1px solid ${LINE}`,
              borderRadius: 12, padding: "13px 14px", marginBottom: 10, cursor: "pointer",
              fontFamily: sans, display: "flex", alignItems: "center", justifyContent: "space-between",
            }}>
              <div>
                <div style={{ fontSize: 14.5, color: INK, fontWeight: 600, fontFamily: serif }}>{p.name}</div>
                <div style={{ fontSize: 12, color: SLATE, marginTop: 2 }}>{p.age}{p.sex ? p.sex[0] : ""} \u00b7 {p.town}</div>
                {phone && <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2, fontFamily: mono }}>{phone}</div>}
              </div>
              {score !== null && (
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 9.5, color: SLATE, textTransform: "uppercase" }}>MELD</div>
                  <div style={{ fontFamily: mono, fontSize: 17, fontWeight: 700, color: scoreColor(score) }}>{score}</div>
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---- Screen 16: Follow-up actions hub ----
function FollowupActionsScreen({ onBack, patient, onAddMeld, onAddChildPugh, onDdlt, onUpdateStatus, onViewSummary, onMedications, onHcc }) {
  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Follow-up visit" onBack={onBack} />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: 24, fontFamily: sans, gap: 12 }}>
        {patient && (
          <div style={{
            background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: "14px 16px", marginBottom: 8,
          }}>
            <div style={{ fontSize: 16, color: INK, fontWeight: 700, fontFamily: serif }}>{patient.name}</div>
            <div style={{ fontSize: 12.5, color: SLATE, marginTop: 2 }}>
              {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
            </div>
          </div>
        )}

        <div style={{ fontSize: 12, color: SLATE, marginBottom: 2 }}>What would you like to add?</div>

        <button onClick={onAddMeld} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`, borderRadius: 12, padding: "16px", cursor: "pointer",
        }}>
          <span style={{
            width: 38, height: 38, borderRadius: 10, background: MAROON, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0,
          }}>M</span>
          <div>
            <div style={{ fontSize: 14.5, color: INK, fontWeight: 700, fontFamily: serif }}>Add MELD reading</div>
            <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>New dated lab entry</div>
          </div>
        </button>

        <button onClick={onAddChildPugh} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`, borderRadius: 12, padding: "16px", cursor: "pointer",
        }}>
          <span style={{
            width: 38, height: 38, borderRadius: 10, background: GREEN, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0,
          }}>CP</span>
          <div>
            <div style={{ fontSize: 14.5, color: INK, fontWeight: 700, fontFamily: serif }}>Add Child-Pugh reading</div>
            <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>New dated assessment</div>
          </div>
        </button>

        <button onClick={onDdlt} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`, borderRadius: 12, padding: "16px", cursor: "pointer",
        }}>
          <span style={{
            width: 38, height: 38, borderRadius: 10, background: BLUE, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0,
          }}>DD</span>
          <div>
            <div style={{ fontSize: 14.5, color: INK, fontWeight: 700, fontFamily: serif }}>DDLT registration</div>
            <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>View or update transplant listing</div>
          </div>
        </button>

        <button onClick={onUpdateStatus} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`, borderRadius: 12, padding: "16px", cursor: "pointer",
        }}>
          <span style={{
            width: 38, height: 38, borderRadius: 10, background: CYAN, color: INK,
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0,
          }}>S</span>
          <div>
            <div style={{ fontSize: 14.5, color: INK, fontWeight: 700, fontFamily: serif }}>Update patient status</div>
            <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>Transplanted, expired, lost to follow-up, etc.</div>
          </div>
        </button>

        <button onClick={onViewSummary} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`, borderRadius: 12, padding: "16px", cursor: "pointer",
        }}>
          <span style={{
            width: 38, height: 38, borderRadius: 10, background: INK, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0,
          }}>i</span>
          <div>
            <div style={{ fontSize: 14.5, color: INK, fontWeight: 700, fontFamily: serif }}>View patient summary</div>
            <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>Everything captured so far, in one view</div>
          </div>
        </button>

        <button onClick={onMedications} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`, borderRadius: 12, padding: "16px", cursor: "pointer",
        }}>
          <span style={{
            width: 38, height: 38, borderRadius: 10, background: BLUE, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 700, flexShrink: 0,
          }}>Rx</span>
          <div>
            <div style={{ fontSize: 14.5, color: INK, fontWeight: 700, fontFamily: serif }}>Medications</div>
            <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>Current list, dose changes, stop/restart</div>
          </div>
        </button>

        <button onClick={onHcc} style={{
          width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 14,
          background: CARD, border: `1.5px solid ${LINE}`, borderRadius: 12, padding: "16px", cursor: "pointer",
        }}>
          <span style={{
            width: 38, height: 38, borderRadius: 10, background: GREEN, color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0,
          }}>HCC</span>
          <div>
            <div style={{ fontSize: 14.5, color: INK, fontWeight: 700, fontFamily: serif }}>HCC surveillance</div>
            <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>AFP + imaging screening tracker</div>
          </div>
        </button>
      </div>
    </div>
  );
}

// ---- Screen 17: Patient status (end-state tracking) ----
const PATIENT_STATUSES = [
  "Active / Under care",
  "Transplanted",
  "Expired",
  "Lost to Follow-up",
  "Transferred to another center",
  "Recovered / Discharged",
  "Declined further treatment",
  "Palliative care",
];

const STATUS_DETAIL_FIELDS = {
  "Transplanted": [
    { key: "transplantType", label: "Transplant type", type: "select", options: ["Living Donor", "Deceased Donor"] },
    { key: "transplantDate", label: "Date of transplant", type: "date" },
    { key: "transplantCenter", label: "Transplant center", type: "text" },
  ],
  "Expired": [
    { key: "dateOfDeath", label: "Date of death", type: "date" },
    { key: "causeOfDeath", label: "Cause of death (optional)", type: "text" },
  ],
  "Lost to Follow-up": [
    { key: "lastContactDate", label: "Last contact date (optional)", type: "date" },
  ],
  "Transferred to another center": [
    { key: "transferredTo", label: "Transferred to", type: "text" },
  ],
  "Palliative care": [
    { key: "palliativeStartDate", label: "Start date (optional)", type: "date" },
  ],
  "Active / Under care": [],
  "Recovered / Discharged": [],
  "Declined further treatment": [],
};

function statusColor(status) {
  if (status === "Transplanted" || status === "Recovered / Discharged") return GREEN;
  if (status === "Expired") return MAROON;
  if (status === "Active / Under care") return BLUE;
  return "#B08A2E"; // amber-ish for the more ambiguous/attention-needed statuses
}

function PatientStatusScreen({ onBack, patient, token }) {
  const [status, setStatus] = useState("");
  const [details, setDetails] = useState({});
  const [notes, setNotes] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!patient || !patient.id) { setLoading(false); return; }
      try {
        const data = await apiFetch(`/patients/${patient.id}/status`, { token });
        const latest = (data.entries || [])[0];
        if (!cancelled && latest) {
          setStatus(latest.status);
          setDetails(latest.details || {});
          setNotes(latest.notes || "");
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const fields = STATUS_DETAIL_FIELDS[status] || [];
  const canSubmit = !!status;

  function handleStatusChange(v) {
    setStatus(v);
    setDetails({});
    setSaved(false);
  }

  function updateDetail(key, val) {
    setDetails((prev) => ({ ...prev, [key]: val }));
  }

  async function handleSave() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      await apiFetch(`/patients/${patient.id}/status`, {
        method: "POST", token, body: { status, details, notes },
      });
      setSaved(true);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK, resize: "none",
  };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Patient status" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}

        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>Loading\u2026</div>}

        <Field label="Current status">
          <Select value={status} onChange={handleStatusChange} options={PATIENT_STATUSES} placeholder="Select status" />
        </Field>

        {fields.length > 0 && (
          <div style={{
            border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, marginTop: 4, marginBottom: 16, background: CARD,
          }}>
            <div style={{ fontSize: 11, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 10 }}>
              Details
            </div>
            {fields.map((f) => (
              <Field key={f.key} label={f.label}>
                {f.type === "select" ? (
                  <Select value={details[f.key] || ""} onChange={(v) => updateDetail(f.key, v)} options={f.options} placeholder="Select" />
                ) : (
                  <input
                    type={f.type === "date" ? "date" : "text"}
                    value={details[f.key] || ""}
                    onChange={(e) => updateDetail(f.key, e.target.value)}
                    placeholder={f.type === "date" ? undefined : f.label}
                    style={inputStyle}
                  />
                )}
              </Field>
            ))}
          </div>
        )}

        <Field label="Notes (optional)">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Any additional context..." style={inputStyle} />
        </Field>

        <button
          disabled={!canSubmit || saving}
          onClick={handleSave}
          style={{
            width: "100%", marginTop: 8, background: (canSubmit && !saving) ? MAROON : LINE,
            color: (canSubmit && !saving) ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: (canSubmit && !saving) ? "pointer" : "not-allowed",
          }}
        >{saving ? "Saving\u2026" : saved ? "Saved \u2713" : "Save status"}</button>

        {saved && (
          <div style={{
            marginTop: 16, background: `${statusColor(status)}22`, border: `1px solid ${statusColor(status)}`, borderRadius: 10,
            padding: "12px 14px", fontSize: 12.5, color: INK,
          }}>
            <b>{status}</b>
            {Object.keys(details).length > 0 && (
              <div style={{ marginTop: 4, color: SLATE }}>
                {Object.entries(details).filter(([, v]) => v).map(([k, v]) => `${v}`).join(" \u00b7 ")}
              </div>
            )}
            {notes && <div style={{ marginTop: 4, color: SLATE }}>{notes}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Screen 18: Patient summary ----
function SummarySection({ title, children }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ fontSize: 11, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8, fontFamily: sans }}>
        {title}
      </div>
      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: 14 }}>
        {children}
      </div>
    </div>
  );
}

function EmptyNote({ text = "Not recorded yet" }) {
  return <div style={{ fontSize: 12.5, color: SLATE, fontStyle: "italic" }}>{text}</div>;
}

function SummaryScreen({ onBack, patient, token }) {
  const [meldReadings, setMeldReadings] = useState([]);
  const [cpReadings, setCpReadings] = useState([]);
  const [etiologyData, setEtiologyData] = useState(null);
  const [diseaseStatusData, setDiseaseStatusData] = useState(null);
  const [endoscopyData, setEndoscopyData] = useState(null);
  const [ddltData, setDdltData] = useState(null);
  const [patientStatusData, setPatientStatusData] = useState(null);
  const [medicationsData, setMedicationsData] = useState([]);
  const [hccData, setHccData] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function safeGet(path) {
      try { return await apiFetch(path, { token }); } catch (err) { return null; }
    }
    async function load() {
      if (!patient || !patient.id) { setLoading(false); return; }
      const [meldData, cpData, etioData, dsData, endoData, ddltRes, statusRes, medsData, hccRes] = await Promise.all([
        safeGet(`/patients/${patient.id}/meld`),
        safeGet(`/patients/${patient.id}/child-pugh`),
        safeGet(`/patients/${patient.id}/etiology`),
        safeGet(`/patients/${patient.id}/disease-status`),
        safeGet(`/patients/${patient.id}/endoscopy`),
        safeGet(`/patients/${patient.id}/ddlt`),
        safeGet(`/patients/${patient.id}/status`),
        safeGet(`/patients/${patient.id}/medications`),
        safeGet(`/patients/${patient.id}/hcc`),
      ]);
      if (cancelled) return;
      if (meldData) setMeldReadings(meldData.readings || []);
      if (cpData) setCpReadings(cpData.readings || []);
      if (etioData) {
        const latest = (etioData.entries || [])[0];
        if (latest) setEtiologyData({ etiology: latest.etiology, supportInfo: latest.supportInfo, notes: latest.notes });
      }
      if (dsData) {
        const latest = (dsData.entries || [])[0];
        if (latest) setDiseaseStatusData({ status: latest.status, events: latest.events, onsetDate: latest.onsetDate ? latest.onsetDate.slice(0, 10) : null });
      }
      if (endoData) {
        const latest = (endoData.entries || [])[0];
        if (latest) setEndoscopyData(latest);
      }
      if (ddltRes) {
        const latest = (ddltRes.entries || [])[0];
        if (latest) setDdltData(latest);
      }
      if (statusRes) {
        const latest = (statusRes.entries || [])[0];
        if (latest) setPatientStatusData({ status: latest.status, details: latest.details, notes: latest.notes });
      }
      if (medsData) setMedicationsData(medsData.medications || []);
      if (hccRes) setHccData(hccRes.entries || []);
      setLoading(false);
    }
    load();
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const latestMeld = meldReadings.length > 0 ? meldReadings[meldReadings.length - 1] : null;
  const latestCp = cpReadings.length > 0 ? cpReadings[cpReadings.length - 1] : null;
  const meldTrend = meldReadings.map((r) => r.meldNa ?? r.meld);
  const cpTrend = cpReadings.map((r) => r.totalScore);

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Patient summary" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {!patient ? (
          <EmptyNote text="No patient selected." />
        ) : (
          <>
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 19, color: INK, fontWeight: 700, fontFamily: serif }}>{patient.name}</div>
              <div style={{ fontSize: 12.5, color: SLATE, marginTop: 2 }}>
                {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
              </div>
              {(patient.phones || []).length > 0 && (
                <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 2 }}>
                  {patient.phones.map((ph, i) => (
                    <div key={i} style={{ fontSize: 12, color: SLATE, fontFamily: mono }}>
                      {ph.number}{ph.contactName ? ` \u2014 ${ph.contactName}${ph.relation ? ` (${ph.relation})` : ""}` : ""}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <SummarySection title="MELD / MELD-Na">
              {loading ? <EmptyNote text="Loading\u2026" /> : latestMeld ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontFamily: mono, fontSize: 26, fontWeight: 700, color: scoreColor(latestMeld.meldNa ?? latestMeld.meld) }}>
                      {latestMeld.meldNa ?? latestMeld.meld}
                    </div>
                    <div style={{ fontSize: 11, color: SLATE, marginTop: 2 }}>as of {formatDate(latestMeld.date.slice(0, 10))}</div>
                  </div>
                  <Sparkline data={meldTrend} color={scoreColor(latestMeld.meldNa ?? latestMeld.meld)} />
                </div>
              ) : <EmptyNote />}
            </SummarySection>

            <SummarySection title="Child-Pugh">
              {loading ? <EmptyNote text="Loading\u2026" /> : latestCp ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div>
                    <div style={{ fontFamily: mono, fontSize: 26, fontWeight: 700, color: cpColor(latestCp.scoreClass) }}>
                      {latestCp.totalScore} <span style={{ fontSize: 16 }}>({latestCp.scoreClass})</span>
                    </div>
                    <div style={{ fontSize: 11, color: SLATE, marginTop: 2 }}>as of {formatDate(latestCp.date.slice(0, 10))}</div>
                  </div>
                  <Sparkline data={cpTrend} color={cpColor(latestCp.scoreClass)} />
                </div>
              ) : <EmptyNote />}
            </SummarySection>

            <SummarySection title="Etiology">
              {etiologyData && etiologyData.etiology ? (
                <>
                  <div style={{ fontSize: 14, color: INK, fontWeight: 700, fontFamily: serif }}>{etiologyData.etiology}</div>
                  {Object.entries(etiologyData.supportInfo || {}).filter(([, v]) => v).length > 0 && (
                    <div style={{ fontSize: 12, color: SLATE, marginTop: 6, lineHeight: 1.6 }}>
                      {Object.entries(etiologyData.supportInfo).filter(([, v]) => v).map(([k, v]) => v).join(" \u00b7 ")}
                    </div>
                  )}
                  {etiologyData.notes && <div style={{ fontSize: 12, color: SLATE, marginTop: 6 }}>{etiologyData.notes}</div>}
                </>
              ) : <EmptyNote />}
            </SummarySection>

            <SummarySection title="Disease status">
              {diseaseStatusData && diseaseStatusData.status ? (
                <>
                  <div style={{ fontSize: 14, color: INK, fontWeight: 700, fontFamily: serif }}>
                    {diseaseStatusData.status === "compensated" ? "Compensated" : "Decompensated"}
                  </div>
                  {diseaseStatusData.events && diseaseStatusData.events.length > 0 && (
                    <div style={{ fontSize: 12, color: SLATE, marginTop: 6 }}>{diseaseStatusData.events.join(", ")}</div>
                  )}
                  {diseaseStatusData.onsetDate && (
                    <div style={{ fontSize: 11.5, color: SLATE, marginTop: 4 }}>Since {formatDate(diseaseStatusData.onsetDate)}</div>
                  )}
                </>
              ) : <EmptyNote />}
            </SummarySection>

            <SummarySection title="Endoscopy findings">
              {endoscopyData ? (
                <div style={{ fontSize: 12.5, color: INK, lineHeight: 1.7 }}>
                  <div>Esophageal varices: <b>{endoscopyData.varices}</b></div>
                  {endoscopyData.redSigns && <div>Red color signs: <b>{endoscopyData.redSigns}</b></div>}
                  <div>Gastric varices: <b>{endoscopyData.gastricVarices}</b></div>
                  <div>Portal hypertensive gastropathy: <b>{endoscopyData.phg}</b></div>
                  {endoscopyData.intervention && endoscopyData.intervention !== "None" && (
                    <div>Intervention: <b>{endoscopyData.intervention}</b></div>
                  )}
                  {endoscopyData.notes && <div style={{ marginTop: 4, color: SLATE }}>{endoscopyData.notes}</div>}
                </div>
              ) : <EmptyNote text="No endoscopy encounter recorded" />}
            </SummarySection>

            <SummarySection title="DDLT registration">
              {ddltData && ddltData.registered ? (
                ddltData.registered === "yes" ? (
                  <div style={{ fontSize: 12.5, color: INK }}>
                    Registered at <b>{ddltData.center}</b> \u00b7 Waitlist #{ddltData.waitlistNumber}
                  </div>
                ) : (
                  <div style={{ fontSize: 12.5, color: INK }}>Not registered for DDLT</div>
                )
              ) : <EmptyNote />}
            </SummarySection>

            <SummarySection title="Patient status">
              {patientStatusData && patientStatusData.status ? (
                <>
                  <div style={{
                    display: "inline-block", fontSize: 12.5, fontWeight: 700, color: "#fff",
                    background: statusColor(patientStatusData.status), borderRadius: 20, padding: "3px 12px",
                  }}>{patientStatusData.status}</div>
                  {patientStatusData.details && Object.entries(patientStatusData.details).filter(([, v]) => v).length > 0 && (
                    <div style={{ fontSize: 12, color: SLATE, marginTop: 8 }}>
                      {Object.entries(patientStatusData.details).filter(([, v]) => v).map(([k, v]) => v).join(" \u00b7 ")}
                    </div>
                  )}
                  {patientStatusData.notes && <div style={{ fontSize: 12, color: SLATE, marginTop: 6 }}>{patientStatusData.notes}</div>}
                </>
              ) : <EmptyNote text="Active / under care (default)" />}
            </SummarySection>

            <SummarySection title="Current medications">
              {medicationsData && medicationsData.filter((m) => m.status === "Active").length > 0 ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {medicationsData.filter((m) => m.status === "Active").map((m) => (
                    <div key={m.id} style={{ fontSize: 12.5, color: INK }}>
                      <b>{m.name}</b> \u2014 {m.dose} {m.frequency}
                      <span style={{ color: SLATE }}> \u00b7 since {formatDate(m.startDate)}</span>
                    </div>
                  ))}
                </div>
              ) : <EmptyNote />}
            </SummarySection>

            <SummarySection title="HCC surveillance">
              {hccData && hccData.length > 0 ? (() => {
                const latest = [...hccData].sort((a, b) => a.date.localeCompare(b.date))[hccData.length - 1];
                const overdue = latest.nextDue && latest.nextDue < todayStr();
                return (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 700, fontFamily: serif, color: overdue ? MAROON : GREEN }}>
                      {overdue ? "Overdue" : "Up to date"}
                    </div>
                    <div style={{ fontSize: 12, color: SLATE, marginTop: 4 }}>
                      Last: {formatDate(latest.date)} \u00b7 AFP {latest.afp} \u00b7 {latest.modality}
                    </div>
                    <div style={{ fontSize: 12, marginTop: 2, color: findingsColor(latest.findings), fontWeight: 600 }}>
                      {latest.findings}{latest.lirads ? ` \u00b7 ${latest.lirads}` : ""}
                    </div>
                    <div style={{ fontSize: 11.5, color: SLATE, marginTop: 4 }}>Next due {formatDate(latest.nextDue)}</div>
                  </>
                );
              })() : <EmptyNote />}
            </SummarySection>
          </>
        )}
      </div>
    </div>
  );
}

// ---- Screen 19: Medications (current list + dated change log) ----
const MEDICATION_OPTIONS = [
  "Lactulose", "Rifaximin", "Spironolactone", "Furosemide", "Propranolol", "Carvedilol",
  "Tenofovir", "Entecavir", "Ursodeoxycholic acid", "Prednisolone", "Azathioprine",
  "Vitamin K", "Other",
];
const FREQUENCY_OPTIONS = ["OD (once daily)", "BD (twice daily)", "TDS (three times daily)", "QID (four times daily)", "Weekly", "As needed (PRN)", "Other"];
const CHANGE_ACTIONS = ["Add new medication", "Dose/frequency changed", "Stopped", "Restarted"];

let medIdCounter = 1;
function newMedId(prefix) {
  return `${prefix}-${Date.now()}-${medIdCounter++}`;
}

function MedicationsScreen({ onBack, patient, token }) {
  const [meds, setMeds] = useState([]);
  const [log, setLog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [action, setAction] = useState("");
  const [medName, setMedName] = useState("");
  const [customMedName, setCustomMedName] = useState("");
  const [selectedMedName, setSelectedMedName] = useState("");
  const [dose, setDose] = useState("");
  const [frequency, setFrequency] = useState("");
  const [changeDate, setChangeDate] = useState(todayStr());
  const [reason, setReason] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!patient || !patient.id) { setLoading(false); return; }
      try {
        const data = await apiFetch(`/patients/${patient.id}/medications`, { token });
        if (!cancelled) {
          setMeds(data.medications || []);
          setLog(data.changes || []);
        }
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const currentMeds = meds;
  const activeMeds = currentMeds.filter((m) => m.status === "Active");
  const stoppedMeds = currentMeds.filter((m) => m.status === "Stopped");

  function resetForm() {
    setAction(""); setMedName(""); setCustomMedName(""); setSelectedMedName("");
    setDose(""); setFrequency(""); setReason("");
    setChangeDate(todayStr());
  }

  const isNewMed = action === "Add new medication";
  const needsExisting = action === "Dose/frequency changed" || action === "Stopped" || action === "Restarted";
  const eligibleExisting = action === "Restarted" ? stoppedMeds : activeMeds;

  const canSubmit =
    !!action && !!changeDate &&
    (isNewMed
      ? (medName && (medName !== "Other" || customMedName.trim()) && dose.trim() && frequency)
      : (needsExisting && selectedMedName && (action !== "Dose/frequency changed" || (dose.trim() && frequency))));

  async function saveChange() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      if (isNewMed) {
        const finalName = medName === "Other" ? customMedName.trim() : medName;
        const data = await apiFetch(`/patients/${patient.id}/medications`, {
          method: "POST", token, body: { name: finalName, dose, frequency, date: changeDate },
        });
        setMeds((prev) => [...prev, data.medication]);
        setLog((prev) => [...prev, data.change]);
        setSavedMsg(`Started: ${finalName}`);
      } else {
        const med = currentMeds.find((m) => m.name === selectedMedName);
        if (!med) throw new Error("Medication not found.");
        const data = await apiFetch(`/patients/${patient.id}/medications/${med.id}/change`, {
          method: "POST", token, body: { action, date: changeDate, dose, frequency, reason },
        });
        setMeds((prev) => prev.map((m) => m.id === data.medication.id ? data.medication : m));
        setLog((prev) => [...prev, data.change]);
        setSavedMsg(`${action}: ${med.name}`);
      }
      resetForm();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK,
  };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Medications" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}

        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>Loading\u2026</div>}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, fontFamily: serif }}>Current medications</div>
          <button onClick={() => { setAction("Add new medication"); setSelectedMedName(""); }} style={{
            background: "none", border: "none", color: MAROON, fontSize: 12, fontWeight: 700, cursor: "pointer",
          }}>+ Add medication</button>
        </div>
        {activeMeds.length === 0 ? (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 18 }}>No active medications recorded.</div>
        ) : (
          <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, overflow: "hidden", background: CARD, marginBottom: 18 }}>
            {activeMeds.map((m, i) => (
              <div key={m.id} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                padding: "10px 12px", borderBottom: i < activeMeds.length - 1 ? `1px solid ${LINE}` : "none",
              }}>
                <div>
                  <div style={{ fontSize: 13, color: INK, fontWeight: 600 }}>{m.name}</div>
                  <div style={{ fontSize: 11, color: SLATE, marginTop: 1 }}>{m.dose} \u00b7 {m.frequency} \u00b7 since {formatDate(m.startDate)}</div>
                </div>
                <span style={{
                  fontSize: 10, textTransform: "uppercase", color: GREEN, border: `1px solid ${GREEN}`,
                  borderRadius: 20, padding: "2px 8px",
                }}>Active</span>
              </div>
            ))}
          </div>
        )}

        {stoppedMeds.length > 0 && (
          <div style={{ marginBottom: 18 }}>
            <div style={{ fontSize: 11, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>Stopped</div>
            {stoppedMeds.map((m) => (
              <div key={m.id} style={{ fontSize: 12, color: SLATE, marginBottom: 3 }}>{m.name} \u2014 {m.dose} {m.frequency}</div>
            ))}
          </div>
        )}

        <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, marginBottom: 10, fontFamily: serif }}>Log a change</div>

        <Field label="Action">
          <Select value={action} onChange={(v) => { setAction(v); setSelectedMedId(""); setDose(""); setFrequency(""); }} options={CHANGE_ACTIONS} placeholder="What changed?" />
        </Field>

        {isNewMed && (
          <>
            <Field label="Medication">
              <Select value={medName} onChange={setMedName} options={MEDICATION_OPTIONS} placeholder="Select medication" />
            </Field>
            {medName === "Other" && (
              <Field label="Medication name">
                <input value={customMedName} onChange={(e) => setCustomMedName(e.target.value)} placeholder="Enter medication name" style={inputStyle} />
              </Field>
            )}
            <Field label="Dose">
              <input value={dose} onChange={(e) => setDose(e.target.value)} placeholder="e.g. 30 mL, 100 mg" style={inputStyle} />
            </Field>
            <Field label="Frequency">
              <Select value={frequency} onChange={setFrequency} options={FREQUENCY_OPTIONS} placeholder="Select frequency" />
            </Field>
          </>
        )}

        {needsExisting && (
          <>
            <Field label={action === "Restarted" ? "Which stopped medication?" : "Which medication?"}>
              <Select
                value={selectedMedName}
                onChange={setSelectedMedName}
                options={eligibleExisting.map((m) => m.name)}
                placeholder={eligibleExisting.length === 0 ? "None available" : "Select medication"}
              />
            </Field>
            {action === "Dose/frequency changed" && (
              <>
                <Field label="New dose">
                  <input value={dose} onChange={(e) => setDose(e.target.value)} placeholder="e.g. 40 mg" style={inputStyle} />
                </Field>
                <Field label="New frequency">
                  <Select value={frequency} onChange={setFrequency} options={FREQUENCY_OPTIONS} placeholder="Select frequency" />
                </Field>
              </>
            )}
            {action === "Restarted" && (
              <div style={{ fontSize: 11.5, color: SLATE, marginBottom: 10 }}>
                Dose/frequency optional \u2014 leave blank to resume at the previous dose.
              </div>
            )}
          </>
        )}

        {action && (
          <>
            <Field label="Date">
              <input type="date" value={changeDate} onChange={(e) => setChangeDate(e.target.value)} style={inputStyle} />
            </Field>
            <Field label="Reason / notes (optional)">
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. worsening ascites" style={inputStyle} />
            </Field>
          </>
        )}

        <button
          disabled={!canSubmit || saving}
          onClick={saveChange}
          style={{
            width: "100%", marginTop: 8, background: (canSubmit && !saving) ? MAROON : LINE,
            color: (canSubmit && !saving) ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: (canSubmit && !saving) ? "pointer" : "not-allowed", marginBottom: 20,
          }}
        >{saving ? "Saving\u2026" : "Save change"}</button>

        {savedMsg && (
          <div style={{
            background: GREEN_DIM, border: `1px solid ${GREEN}`, borderRadius: 10,
            padding: "10px 14px", fontSize: 12, color: INK, marginBottom: 20,
          }}>{savedMsg}</div>
        )}

        {log.length > 0 && (
          <>
            <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, marginBottom: 8, fontFamily: serif }}>Change history</div>
            <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, overflow: "hidden", background: CARD }}>
              {[...log].reverse().map((entry, i) => (
                <div key={entry.id} style={{
                  padding: "10px 12px", borderBottom: i < log.length - 1 ? `1px solid ${LINE}` : "none",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 12.5, color: INK, fontWeight: 600 }}>{entry.medName}</span>
                    <span style={{ fontSize: 11, color: SLATE }}>{formatDate(entry.date)}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>
                    {entry.action}{entry.dose ? ` \u2014 ${entry.dose} ${entry.frequency || ""}` : ""}
                  </div>
                  {entry.reason && <div style={{ fontSize: 11, color: SLATE, marginTop: 2 }}>{entry.reason}</div>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---- Screen 20: HCC surveillance ----
const IMAGING_MODALITIES = ["Ultrasound", "Triple-phase CT", "Contrast-enhanced MRI", "CT (routine)", "Other"];
const IMAGING_FINDINGS = ["No lesion", "Indeterminate nodule", "Suspicious lesion", "Definite HCC"];
const LIRADS_OPTIONS = ["LR-1", "LR-2", "LR-3", "LR-4", "LR-5", "LR-M", "LR-TIV"];

function addMonths(dateStr, months) {
  const d = new Date(dateStr + "T00:00:00");
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function findingsColor(findings) {
  if (findings === "Definite HCC") return MAROON;
  if (findings === "Suspicious lesion") return "#B08A2E";
  if (findings === "Indeterminate nodule") return BLUE;
  return GREEN;
}

function HccSurveillanceScreen({ onBack, patient, token }) {
  const [date, setDate] = useState(todayStr());
  const [afp, setAfp] = useState("");
  const [modality, setModality] = useState("");
  const [findings, setFindings] = useState("");
  const [lirads, setLirads] = useState("");
  const [nextDue, setNextDue] = useState(addMonths(todayStr(), 6));
  const [notes, setNotes] = useState("");
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!patient || !patient.id) { setLoading(false); return; }
      try {
        const data = await apiFetch(`/patients/${patient.id}/hcc`, { token });
        if (!cancelled) setList(data.entries || []);
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [patient && patient.id]);

  const canSubmit = date && afp.trim() && modality && findings;

  function handleDateChange(v) {
    setDate(v);
    setNextDue(addMonths(v, 6));
  }

  async function saveEntry() {
    if (!canSubmit || saving) return;
    setSaving(true);
    setErrorMsg("");
    try {
      const data = await apiFetch(`/patients/${patient.id}/hcc`, {
        method: "POST", token,
        body: { date, afp: parseFloat(afp), modality, findings, lirads, nextDue, notes },
      });
      setList((prev) => [...prev, data.entry]);
      setAfp(""); setModality(""); setFindings(""); setLirads(""); setNotes("");
      const nextDate = todayStr();
      setDate(nextDate);
      setNextDue(addMonths(nextDate, 6));
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  }

  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;
  const afpTrend = sorted.map((e) => e.afp);

  const today = todayStr();
  const isOverdue = latest && latest.nextDue && latest.nextDue < today;

  const inputStyle = {
    width: "100%", border: `1px solid ${LINE}`, borderRadius: 10, padding: "11px 12px",
    fontSize: 13.5, fontFamily: sans, outline: "none", boxSizing: "border-box", background: CARD, color: INK, resize: "none",
  };

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="HCC surveillance" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 20px 24px", fontFamily: sans }}>
        {patient && (
          <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>
            {patient.name} \u00b7 {patient.age}{patient.sex ? patient.sex[0] : ""} \u00b7 {patient.town}
          </div>
        )}

        <ErrorBanner message={errorMsg} />
        {loading && <div style={{ fontSize: 12, color: SLATE, marginBottom: 16 }}>Loading\u2026</div>}

        <div style={{
          background: CARD, border: `1px solid ${LINE}`, borderRadius: 12, padding: "14px",
          display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18,
        }}>
          <div>
            <div style={{ fontSize: 10, color: SLATE, textTransform: "uppercase", letterSpacing: 0.4 }}>Surveillance status</div>
            {latest ? (
              <>
                <div style={{
                  fontSize: 15, fontWeight: 700, fontFamily: serif,
                  color: isOverdue ? MAROON : GREEN,
                }}>{isOverdue ? "Overdue" : "Up to date"}</div>
                <div style={{ fontSize: 11, color: SLATE, marginTop: 2 }}>Next due {formatDate(latest.nextDue)}</div>
              </>
            ) : (
              <div style={{ fontSize: 13, color: SLATE, marginTop: 2 }}>No surveillance recorded</div>
            )}
          </div>
          {sorted.length > 1 && <Sparkline data={afpTrend} color={isOverdue ? MAROON : GREEN} />}
        </div>

        <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, marginBottom: 10, fontFamily: serif }}>Add a screening</div>

        <Field label="Date">
          <input type="date" value={date} onChange={(e) => handleDateChange(e.target.value)} style={inputStyle} />
        </Field>

        <Field label="AFP (ng/mL)">
          <input value={afp} onChange={(e) => setAfp(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="e.g. 8.2" style={{ ...inputStyle, fontFamily: mono }} />
        </Field>

        <Field label="Imaging modality">
          <Select value={modality} onChange={setModality} options={IMAGING_MODALITIES} placeholder="Select modality" />
        </Field>

        <Field label="Imaging findings">
          <Select value={findings} onChange={setFindings} options={IMAGING_FINDINGS} placeholder="Select findings" />
        </Field>

        {(findings === "Suspicious lesion" || findings === "Definite HCC" || findings === "Indeterminate nodule") && (
          <Field label="LI-RADS category (optional)">
            <Select value={lirads} onChange={setLirads} options={LIRADS_OPTIONS} placeholder="Select category" />
          </Field>
        )}

        <Field label="Next surveillance due">
          <input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} style={inputStyle} />
        </Field>

        <Field label="Notes (optional)">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Any additional context..." style={inputStyle} />
        </Field>

        <button
          disabled={!canSubmit || saving}
          onClick={saveEntry}
          style={{
            width: "100%", marginTop: 8, background: (canSubmit && !saving) ? MAROON : LINE,
            color: (canSubmit && !saving) ? "#fff" : SLATE, border: "none",
            borderRadius: 10, padding: "13px", fontSize: 14, fontWeight: 700,
            cursor: (canSubmit && !saving) ? "pointer" : "not-allowed", marginBottom: 20,
          }}
        >{saving ? "Saving\u2026" : "+ Save screening"}</button>

        {sorted.length > 0 && (
          <>
            <div style={{ fontSize: 12.5, color: INK, fontWeight: 700, marginBottom: 8, fontFamily: serif }}>History</div>
            <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, overflow: "hidden", background: CARD }}>
              {[...sorted].reverse().map((e, i) => (
                <div key={e.id} style={{
                  padding: "10px 12px", borderBottom: i < sorted.length - 1 ? `1px solid ${LINE}` : "none",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12.5, color: INK, fontWeight: 600 }}>{formatDate(e.date)}</span>
                    <span style={{ fontFamily: mono, fontSize: 13, color: INK }}>AFP {e.afp}</span>
                  </div>
                  <div style={{ fontSize: 11, color: SLATE, marginTop: 2 }}>{e.modality}</div>
                  <div style={{ fontSize: 11.5, marginTop: 2, color: findingsColor(e.findings), fontWeight: 600 }}>
                    {e.findings}{e.lirads ? ` \u00b7 ${e.lirads}` : ""}
                  </div>
                  {e.notes && <div style={{ fontSize: 11, color: SLATE, marginTop: 2 }}>{e.notes}</div>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ---- Screen 21: Department dashboard (cross-patient view) ----
function DashboardCard({ label, value, color }) {
  return (
    <div style={{
      flex: 1, background: CARD, border: `1px solid ${LINE}`, borderRadius: 12,
      padding: "12px 10px", textAlign: "center",
    }}>
      <div style={{ fontFamily: mono, fontSize: 22, fontWeight: 700, color: color || INK }}>{value}</div>
      <div style={{ fontSize: 9.5, color: SLATE, textTransform: "uppercase", letterSpacing: 0.3, marginTop: 2 }}>{label}</div>
    </div>
  );
}

function DashboardBadge({ text, color }) {
  return (
    <span style={{
      fontSize: 9.5, fontWeight: 700, color: "#fff", background: color,
      borderRadius: 20, padding: "2px 8px", marginRight: 4, display: "inline-block", marginTop: 3,
    }}>{text}</span>
  );
}

function DashboardScreen({ onBack, token, onSelectPatient }) {
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [sortBy, setSortBy] = useState("meld"); // "meld" | "name"

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const data = await apiFetch("/patients", { token });
        if (!cancelled) setPatients(data.patients || []);
      } catch (err) {
        if (!cancelled) setErrorMsg(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  function getLatestMeld(p) {
    if (p.meldReadings && p.meldReadings.length > 0) {
      const last = p.meldReadings[p.meldReadings.length - 1];
      return last.meldNa ?? last.meld;
    }
    return p.latestMeld ?? null;
  }

  function getLatestCp(p) {
    if (p.cpReadings && p.cpReadings.length > 0) {
      const last = p.cpReadings[p.cpReadings.length - 1];
      return { total: last.totalScore, class: last.scoreClass };
    }
    return p.latestChildPugh || null;
  }

  // The backend (real or mock) already computes decompensated/ddltListed/status/hccNextDue
  // per patient in GET /patients — the dashboard just needs to interpret them.
  const enriched = patients.map((p) => {
    const meld = getLatestMeld(p);
    const cp = getLatestCp(p);
    const decompensated = !!p.decompensated;
    const hccOverdue = p.hccNextDue ? p.hccNextDue.slice(0, 10) < todayStr() : false;
    const ddltListed = !!p.ddltListed;
    const status = p.status || null;
    const flaggedStatus = status && status !== "Active / Under care";
    return { ...p, meld, cp, decompensated, hccOverdue, ddltListed, status, flaggedStatus };
  });

  const sorted = [...enriched].sort((a, b) => {
    if (sortBy === "meld") return (b.meld ?? -1) - (a.meld ?? -1);
    return a.name.localeCompare(b.name);
  });

  const totalPatients = patients.length;
  const decompensatedCount = enriched.filter((p) => p.decompensated).length;
  const hccOverdueCount = enriched.filter((p) => p.hccOverdue).length;
  const ddltCount = enriched.filter((p) => p.ddltListed).length;

  return (
    <div style={{ background: PAPER, height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
      <TopBar title="Department dashboard" onBack={onBack} />
      <div style={{ flex: 1, overflowY: "auto", padding: "16px 16px 20px", fontFamily: sans }}>
        <ErrorBanner message={errorMsg} />

        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <DashboardCard label="Patients" value={totalPatients} />
          <DashboardCard label="Decompensated" value={decompensatedCount} color={decompensatedCount > 0 ? MAROON : INK} />
          <DashboardCard label="HCC overdue" value={hccOverdueCount} color={hccOverdueCount > 0 ? MAROON : INK} />
          <DashboardCard label="DDLT listed" value={ddltCount} color={BLUE} />
        </div>

        <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
          {[{ id: "meld", label: "Sort: MELD" }, { id: "name", label: "Sort: Name" }].map((s) => (
            <button key={s.id} onClick={() => setSortBy(s.id)} style={{
              padding: "6px 12px", borderRadius: 20, cursor: "pointer",
              border: `1px solid ${sortBy === s.id ? MAROON : LINE}`,
              background: sortBy === s.id ? MAROON : CARD,
              color: sortBy === s.id ? "#fff" : SLATE,
              fontSize: 11.5, fontWeight: 600,
            }}>{s.label}</button>
          ))}
        </div>

        {loading && <div style={{ fontSize: 12, color: SLATE, textAlign: "center", marginTop: 20 }}>Loading patients\u2026</div>}
        {!loading && sorted.length === 0 && (
          <div style={{ fontSize: 12.5, color: SLATE, textAlign: "center", marginTop: 30 }}>No patients registered yet.</div>
        )}

        {sorted.map((p) => (
          <button key={p.id} onClick={() => onSelectPatient(p)} style={{
            width: "100%", textAlign: "left", background: CARD, border: `1px solid ${LINE}`,
            borderRadius: 12, padding: "12px 14px", marginBottom: 10, cursor: "pointer", fontFamily: sans,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <div style={{ fontSize: 14, color: INK, fontWeight: 600, fontFamily: serif }}>{p.name}</div>
                <div style={{ fontSize: 11.5, color: SLATE, marginTop: 2 }}>{p.age}{p.sex ? p.sex[0] : ""} \u00b7 {p.town}</div>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                {p.meld !== null && (
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 9, color: SLATE, textTransform: "uppercase" }}>MELD</div>
                    <div style={{ fontFamily: mono, fontSize: 16, fontWeight: 700, color: scoreColor(p.meld) }}>{p.meld}</div>
                  </div>
                )}
                {p.cp && (
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 9, color: SLATE, textTransform: "uppercase" }}>CP</div>
                    <div style={{ fontFamily: mono, fontSize: 16, fontWeight: 700, color: cpColor(p.cp.class) }}>{p.cp.class}</div>
                  </div>
                )}
              </div>
            </div>
            {(p.decompensated || p.hccOverdue || p.ddltListed || p.flaggedStatus) && (
              <div style={{ marginTop: 6 }}>
                {p.decompensated && <DashboardBadge text="Decompensated" color={MAROON} />}
                {p.hccOverdue && <DashboardBadge text="HCC overdue" color={"#B08A2E"} />}
                {p.ddltListed && <DashboardBadge text="DDLT listed" color={BLUE} />}
                {p.flaggedStatus && <DashboardBadge text={p.status} color={statusColor(p.status)} />}
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

const NAV_SCREENS = [
  { n: 1, label: "Welcome", step: "welcome" },
  { n: 2, label: "Register", step: "register" },
  { n: 3, label: "Create PIN", step: "screen3" },
  { n: 4, label: "Enter PIN", step: "screen4" },
  { n: 5, label: "Start Visit", step: "screen5" },
  { n: 6, label: "Patient Origin", step: "screen6" },
  { n: 7, label: "New Patient", step: "screen7" },
  { n: 8, label: "MELD", step: "screen8" },
  { n: 9, label: "Child-Pugh", step: "screen9" },
  { n: 10, label: "Etiology", step: "screen10" },
  { n: 11, label: "Disease Status", step: "screen11" },
  { n: 12, label: "DDLT Registration", step: "screen12" },
  { n: 13, label: "Encounter Location", step: "screen13" },
  { n: 14, label: "Endoscopy Findings", step: "screen14" },
  { n: 15, label: "Find Patient", step: "screen15" },
  { n: 16, label: "Follow-up Actions", step: "screen16" },
  { n: 17, label: "Patient Status", step: "screen17" },
  { n: 18, label: "Patient Summary", step: "screen18" },
  { n: 19, label: "Medications", step: "screen19" },
  { n: 20, label: "HCC Surveillance", step: "screen20" },
  { n: 21, label: "Dashboard", step: "screen21" },
];

function ScreenNav({ active, onJump }) {
  return (
    <div style={{
      display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center",
      marginTop: 18, maxWidth: 390, fontFamily: sans,
    }}>
      {NAV_SCREENS.map((s) => {
        const isActive = active === s.step;
        return (
          <button key={s.n} onClick={() => onJump(s.step)} style={{
            display: "flex", alignItems: "center", gap: 6,
            border: `1px solid ${isActive ? MAROON : LINE}`,
            background: isActive ? MAROON : CARD,
            color: isActive ? "#fff" : INK,
            borderRadius: 20, padding: "6px 12px 6px 8px", cursor: "pointer",
          }}>
            <span style={{
              width: 18, height: 18, borderRadius: 99,
              background: isActive ? "#fff" : CYAN,
              color: isActive ? MAROON : INK,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 10.5, fontWeight: 700, fontFamily: sans,
            }}>{s.n}</span>
            <span style={{ fontSize: 12 }}>{s.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function App() {
  const [step, setStep] = useState("welcome"); // welcome | register | screen3 | screen4 | screen5 | screen6 | screen7 | screen8 | screen9
  const [regData, setRegData] = useState(null);
  const [referralData, setReferralData] = useState(null);
  const [patientData, setPatientData] = useState(null);
  const [entryContext, setEntryContext] = useState("new"); // "new" | "followup"
  const [summaryReturnStep, setSummaryReturnStep] = useState("screen11");
  const [token, setToken] = useState(null);
  const [staff, setStaff] = useState(null);

  function handleAuthed(newToken, newStaff) {
    setToken(newToken);
    setStaff(newStaff);
    setStep("screen5");
  }

  function signOut() {
    setToken(null);
    setStaff(null);
    setRegData(null);
    setReferralData(null);
    setPatientData(null);
    setStep("welcome");
  }

  return (
    <div style={{
      minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      background: "transparent", padding: "20px 0", fontFamily: sans,
    }}>
      <div style={{
        width: 390, height: 780, background: PAPER, borderRadius: 36, overflow: "hidden",
        boxShadow: "0 25px 60px rgba(42,31,30,0.25)", border: `8px solid ${INK}`,
        display: "flex", flexDirection: "column", position: "relative",
      }}>
        <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          {step === "welcome" && (
            <WelcomeScreen onRegister={() => setStep("register")} onPin={() => setStep("screen4")} />
          )}
          {step === "register" && (
            <RegisterScreen
              onBack={() => setStep("welcome")}
              onSubmit={(data) => { setRegData(data); setStep("screen3"); }}
            />
          )}
          {step === "screen3" && (
            <CreatePinScreen onBack={() => setStep("welcome")} regData={regData} onRegistered={handleAuthed} />
          )}
          {step === "screen4" && (
            <EnterPinScreen onBack={() => setStep("welcome")} onLoggedIn={handleAuthed} />
          )}
          {step === "screen5" && (
            <VisitTypeScreen
              onBack={signOut}
              onNewPatient={() => { setEntryContext("new"); setStep("screen6"); }}
              onFollowup={() => { setEntryContext("followup"); setStep("screen15"); }}
              onDashboard={() => setStep("screen21")}
              token={token}
            />
          )}
          {step === "screen6" && (
            <PatientOriginScreen
              onBack={() => setStep("screen5")}
              onContinue={(data) => { setReferralData(data); setStep("screen7"); }}
            />
          )}
          {step === "screen7" && (
            <PatientDetailsScreen
              onBack={() => setStep("screen6")}
              token={token}
              initialTown={referralData ? referralData.town : ""}
              referralData={referralData}
              onSubmit={(patient) => { setPatientData(patient); setStep("screen13"); }}
            />
          )}
          {step === "screen13" && (
            <EncounterLocationScreen
              onBack={() => setStep("screen7")}
              patient={patientData}
              onContinue={(location) => {
                if (location === "endoscopy") setStep("screen14");
                else setStep("screen8");
              }}
            />
          )}
          {step === "screen14" && (
            <EndoscopyFindingsScreen
              onBack={() => setStep("screen13")}
              patient={patientData}
              token={token}
              onContinue={() => setStep("screen8")}
            />
          )}
          {step === "screen8" && (
            <MeldCalculatorScreen
              onBack={() => setStep(entryContext === "followup" ? "screen16" : "screen13")}
              patient={patientData}
              token={token}
              onContinue={() => setStep(entryContext === "followup" ? "screen16" : "screen9")}
            />
          )}
          {step === "screen9" && (
            <ChildPughScreen
              onBack={() => setStep("screen8")}
              patient={patientData}
              token={token}
              onContinue={() => setStep(entryContext === "followup" ? "screen16" : "screen10")}
            />
          )}
          {step === "screen10" && (
            <EtiologyScreen
              onBack={() => setStep("screen9")}
              patient={patientData}
              token={token}
              onContinue={() => setStep("screen11")}
            />
          )}
          {step === "screen11" && (
            <DiseaseStatusScreen
              onBack={() => setStep("screen10")}
              patient={patientData}
              token={token}
              onViewSummary={() => { setSummaryReturnStep("screen11"); setStep("screen18"); }}
            />
          )}
          {step === "screen12" && (
            <DDLTRegistrationScreen
              onBack={() => setStep(entryContext === "followup" ? "screen16" : "screen5")}
              patient={patientData}
              token={token}
            />
          )}
          {step === "screen15" && (
            <PatientSearchScreen
              onBack={() => setStep("screen5")}
              token={token}
              onSelect={(patient) => { setPatientData(patient); setStep("screen16"); }}
            />
          )}
          {step === "screen16" && (
            <FollowupActionsScreen
              onBack={() => setStep("screen15")}
              patient={patientData}
              onAddMeld={() => setStep("screen8")}
              onAddChildPugh={() => setStep("screen9")}
              onDdlt={() => setStep("screen12")}
              onUpdateStatus={() => setStep("screen17")}
              onViewSummary={() => { setSummaryReturnStep("screen16"); setStep("screen18"); }}
              onMedications={() => setStep("screen19")}
              onHcc={() => setStep("screen20")}
            />
          )}
          {step === "screen17" && (
            <PatientStatusScreen
              onBack={() => setStep("screen16")}
              patient={patientData}
              token={token}
            />
          )}
          {step === "screen18" && (
            <SummaryScreen
              onBack={() => setStep(summaryReturnStep)}
              patient={patientData}
              token={token}
            />
          )}
          {step === "screen19" && (
            <MedicationsScreen
              onBack={() => setStep("screen16")}
              patient={patientData}
              token={token}
            />
          )}
          {step === "screen20" && (
            <HccSurveillanceScreen
              onBack={() => setStep("screen16")}
              patient={patientData}
              token={token}
            />
          )}
          {step === "screen21" && (
            <DashboardScreen
              onBack={() => setStep("screen5")}
              token={token}
              onSelectPatient={(patient) => {
                setPatientData(patient);
                setSummaryReturnStep("screen21");
                setStep("screen18");
              }}
            />
          )}
        </div>
      </div>
      <ScreenNav active={step} onJump={setStep} />
    </div>
  );
}
