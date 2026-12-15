require('dotenv').config();

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const QRCode = require('qrcode');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { buildParticipantCardSvg, renderIdCardPngBuffer, computeAvatarSeed } = require('./lib/cardRender');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// ============================================================================
// SYMPOSIUM CONFIGURATION (Edit before launch if needed)
// ============================================================================
const PER_HEAD = 250; // Entry fee per person in INR

const EVENTS = [
  {
    no: 1,
    id: 'technical-vision',
    name: 'Technical Vision',
    type: 'Paper Presentation',
    category: 'Technical',
    time: '10:30 AM – 12:45 PM',
    venue: 'ECE Seminar Hall (Block A)',
    teamSize: '1 to 3 members',
    prize: 'Winner & Runner Cash Prize + Certificates',
    description: 'Present papers on AI, IoT, VLSI, 5G/6G, embedded systems and robotics.',
    rules: [
      'Maximum 8 minutes for presentation + 2 minutes for Q&A.',
      'Bring your PPT on a USB drive (and keep an online backup link).',
      'IEEE two-column format is preferred; max 6 pages.',
      'Original work and working simulations carry bonus points.'
    ]
  },
  {
    no: 2,
    id: 'innovation-arena',
    name: 'Innovation Arena',
    type: 'Project Expo',
    category: 'Technical',
    time: '10:30 AM – 1:00 PM',
    venue: 'ECE Innovation & Microprocessor Lab',
    teamSize: '1 to 4 members',
    prize: 'Winner & Runner Cash Prize + Certificates',
    description: 'Exhibit prototypes and working models; explain principle, applications and features.',
    rules: [
      'Working hardware or live software prototypes are mandatory.',
      'Teams must bring their own power extension / laptop if required (230V AC socket provided).',
      'Judges evaluate innovation, circuit/system design, real-world impact, and demo clarity.',
      'Display chart or architecture poster is encouraged.'
    ]
  },
  {
    no: 3,
    id: 'circuit-clash',
    name: 'Circuit Clash',
    type: 'Circuit Debugging',
    category: 'Technical',
    time: '11:00 AM – 12:45 PM',
    venue: 'Analog & Digital Electronics Lab',
    teamSize: '1 to 2 members',
    prize: 'Winner & Runner Cash Prize + Certificates',
    description: 'Find and fix faults in given circuits within the time limit.',
    rules: [
      'Round 1: 20-minute written/MCQs on basic analog, digital & op-amp circuits.',
      'Round 2: Hands-on breadboard debugging and multimeter fault tracing.',
      'Multimeters and components will be provided at the lab desk.',
      'Fastest accurate output wins; safety rules must be followed.'
    ]
  },
  {
    no: 4,
    id: 'technical-brainwave',
    name: 'Technical Brainwave',
    type: 'Technical Quiz',
    category: 'Technical',
    time: '11:30 AM – 1:00 PM',
    venue: 'Communication Systems Lab / Hall B',
    teamSize: '1 to 2 members',
    prize: 'Winner & Runner Cash Prize + Certificates',
    description: 'Rounds on electronics, communication systems and emerging technologies.',
    rules: [
      'Prelims: 25 rapid MCQs covering ECE core, IoT, VLSI, AI & tech trends.',
      'Finals: Buzzer round, visual component identification, and rapid fire.',
      'Mobile phones and smartwatches are strictly prohibited during rounds.',
      'Quizmaster decision is final.'
    ]
  },
  {
    no: 5,
    id: 'code-the-chip',
    name: 'Code the Chip',
    type: 'Embedded Coding',
    category: 'Technical',
    time: '2:00 PM – 3:30 PM',
    venue: 'Embedded Systems Lab',
    teamSize: '1 to 2 members',
    prize: 'Winner & Runner Cash Prize + Certificates',
    description: 'Write Arduino/ESP32 programs for sensor and actuator problems.',
    rules: [
      'Boards (Arduino Uno / ESP32), sensors, and Arduino IDE PCs are provided.',
      'Round 1: Logic & C/Embedded snippet debugging.',
      'Round 2: Live interfacing task with given sensor/actuator within 45 minutes.',
      'Clean code and edge-case handling earn extra marks.'
    ]
  },
  {
    no: 6,
    id: 'signal-hunt',
    name: 'Signal Hunt',
    type: 'Tech Treasure Hunt',
    category: 'Non-Technical',
    time: '2:00 PM – 3:30 PM',
    venue: 'Campus Courtyard & ECE Block',
    teamSize: '2 to 4 members',
    prize: 'Exciting Gift / Cash Prize + Certificates',
    description: 'Solve clues, decode messages and identify components.',
    rules: [
      'Teams decode resistor color codes, Morse/binary clues, and logic riddles.',
      'Stay within the designated campus zone; do not damage clues or lab property.',
      'First team to reach the final checkpoint with all verified clue stamps wins.'
    ]
  },
  {
    no: 7,
    id: 'frequency-fusion',
    name: 'Frequency Fusion',
    type: 'Connections / Rapid Fire',
    category: 'Non-Technical',
    time: '2:15 PM – 3:30 PM',
    venue: 'Seminar Hall 2',
    teamSize: '2 to 3 members',
    prize: 'Exciting Gift / Cash Prize + Certificates',
    description: 'Find links between images, words, symbols and technical terms.',
    rules: [
      'Visual slides connect tech brands, scientists, movies, and ECE concepts.',
      '30 seconds per clue set; fastest buzzer/hand-raise gets priority.',
      'Negative marking applies only in the final tie-breaker round.'
    ]
  },
  {
    no: 8,
    id: 'meme-o-tronics',
    name: 'Meme-O-Tronics',
    type: 'Meme Creation',
    category: 'Non-Technical',
    time: '2:00 PM – 3:15 PM',
    venue: 'Digital Design Studio / Online Desk',
    teamSize: '1 to 2 members',
    prize: 'Exciting Gift / Cash Prize + Certificates',
    description: 'Create memes on electronics, engineering life and technology.',
    rules: [
      'Themes will be announced on the spot (ECE life, AI, exams, lab circuits).',
      'Content must be original, respectful, and college-appropriate (no offensive content).',
      'Judged on humor, relatability, creativity, and clarity.'
    ]
  }
];

const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp' : __dirname);
const DATA_FILE = process.env.DATA_FILE || path.join(DATA_DIR, 'registrations.json');
const RESULTS_FILE = path.join(DATA_DIR, 'results.json');
const FIRESTORE_COLLECTION = process.env.FIRESTORE_COLLECTION || 'registrations';
const FIRESTORE_SETTINGS_COLLECTION = 'settings';

// ============================================================================
// STORAGE HELPERS (Firebase Firestore when configured, else atomic JSON file)
// ============================================================================
let firestoreDb = null;
let firestoreInitAttempted = false;

function getFirestoreDb() {
  if (firestoreInitAttempted) return firestoreDb;
  firestoreInitAttempted = true;

  try {
    let credentialObj = null;
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
      credentialObj = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    } else if (
      process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
    ) {
      credentialObj = {
        project_id: process.env.FIREBASE_PROJECT_ID,
        client_email: process.env.FIREBASE_CLIENT_EMAIL,
        private_key: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
      };
    }

    if (!credentialObj) return null;

    if (!getApps().length) {
      initializeApp({
        credential: cert(credentialObj)
      });
    }
    firestoreDb = getFirestore();
    return firestoreDb;
  } catch (err) {
    console.error('Failed to initialize Firebase Firestore:', err.message);
    return null;
  }
}

function isFirestoreEnabled() {
  return Boolean(getFirestoreDb());
}

function loadJsonRegistrations() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf8').trim();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed to read registrations.json:', err);
    return [];
  }
}

function saveJsonRegistrations(records) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

async function loadRegistrations() {
  const db = getFirestoreDb();
  if (!db) {
    return loadJsonRegistrations();
  }
  const snapshot = await db.collection(FIRESTORE_COLLECTION).get();
  return snapshot.docs.map((doc) => doc.data());
}

async function saveRegistration(record) {
  const db = getFirestoreDb();
  if (db) {
    await db.collection(FIRESTORE_COLLECTION).doc(String(record.orderId)).set(record);
    return;
  }
  const records = loadJsonRegistrations();
  const idx = records.findIndex((r) => r.orderId === record.orderId);
  if (idx === -1) {
    records.push(record);
  } else {
    records[idx] = record;
  }
  saveJsonRegistrations(records);
}

async function loadEventResults() {
  const db = getFirestoreDb();
  if (db) {
    const snap = await db.collection(FIRESTORE_SETTINGS_COLLECTION).doc('event_results').get();
    const data = snap.exists ? snap.data() : null;
    return (data && typeof data.byEvent === 'object' && data.byEvent) ? data.byEvent : {};
  }
  try {
    if (!fs.existsSync(RESULTS_FILE)) return {};
    const raw = fs.readFileSync(RESULTS_FILE, 'utf8').trim();
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    console.error('Failed to read results.json:', err);
    return {};
  }
}

async function saveEventResults(byEvent) {
  const db = getFirestoreDb();
  if (db) {
    await db.collection(FIRESTORE_SETTINGS_COLLECTION).doc('event_results').set({
      byEvent,
      updatedAt: new Date().toISOString()
    });
    return;
  }
  fs.mkdirSync(path.dirname(RESULTS_FILE), { recursive: true });
  const tmpFile = `${RESULTS_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(byEvent, null, 2), 'utf8');
  fs.renameSync(tmpFile, RESULTS_FILE);
}

function getAwardsForRegistration(registrationId, byEvent) {
  const regUpper = String(registrationId || '').trim().toUpperCase();
  if (!regUpper || !byEvent || typeof byEvent !== 'object') return [];
  const awards = [];
  for (const evt of EVENTS) {
    const entry = byEvent[evt.name];
    if (!entry || !Array.isArray(entry.winners)) continue;
    for (const w of entry.winners) {
      if (String(w.registrationId || '').trim().toUpperCase() === regUpper && w.winnerName) {
        awards.push({
          eventName: evt.name,
          eventType: evt.type,
          position: w.position,
          winnerName: w.winnerName
        });
      }
    }
  }
  return awards;
}

// ============================================================================
// UPI & EMAIL HELPERS
// ============================================================================
function getUpiConfig() {
  const upiId = String(process.env.UPI_ID || '').trim();
  const upiName = String(process.env.UPI_NAME || 'FELECIAN-2K27 ECE').trim() || 'FELECIAN-2K27 ECE';
  const configured = Boolean(upiId) && upiId.includes('@') && !upiId.includes('your-upi-id');
  return { configured, upiId: configured ? upiId : '', upiName };
}

function buildUpiUri(upiId, upiName, amount, txnNote) {
  const params = [
    ['pa', upiId],
    ['pn', upiName],
    ['am', String(amount)],
    ['cu', 'INR'],
    ['tn', txnNote]
  ]
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');

  return `upi://pay?${params}`;
}

function normalizeUtr(rawUtr) {
  return String(rawUtr || '')
    .trim()
    .replace(/[\s\-]/g, '')
    .toUpperCase();
}

function getWhatsAppGroupLink() {
  const raw = String(process.env.WHATSAPP_GROUP_LINK || '').trim();
  if (
    !raw ||
    !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+/i.test(raw) ||
    raw.includes('your-group-invite-code')
  ) {
    return '';
  }
  return raw;
}

function getEmailCredentials() {
  const user = String(process.env.GMAIL_USER || '').trim();
  const pass = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const replyTo = String(process.env.REPLY_TO_EMAIL || process.env.COORDINATOR_EMAIL || user).trim();
  return { user, pass, replyTo };
}

const EMAIL_QUEUE_DELAY_MS = 1500;
let emailSendQueue = Promise.resolve();
let lastEmailCompletedAt = 0;

function enqueueEmailSend(taskFn) {
  const queued = emailSendQueue.then(async () => {
    const elapsed = Date.now() - lastEmailCompletedAt;
    if (lastEmailCompletedAt > 0 && elapsed < EMAIL_QUEUE_DELAY_MS) {
      await new Promise((resolve) => setTimeout(resolve, EMAIL_QUEUE_DELAY_MS - elapsed));
    }
    try {
      return await taskFn();
    } finally {
      lastEmailCompletedAt = Date.now();
    }
  });
  emailSendQueue = queued.catch(() => {});
  return queued;
}

function hasValidEmailConfig() {
  const { user, pass } = getEmailCredentials();
  return (
    Boolean(user) &&
    Boolean(pass) &&
    !user.includes('your-symposium-email') &&
    !pass.includes('your-gmail-app-password')
  );
}

function getRequestBaseUrl(req) {
  if (process.env.PUBLIC_BASE_URL) {
    return String(process.env.PUBLIC_BASE_URL).trim().replace(/\/+$/, '');
  }
  if (req && req.headers) {
    const protoRaw = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
      return `${protoRaw || 'https'}://${host}`;
    }
  }
  return '';
}

function createSmtpTransporter(user, pass, mode = 'smtps') {
  const common = {
    host: 'smtp.gmail.com',
    family: 4,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
    auth: { user, pass },
    tls: { minVersion: 'TLSv1.2' }
  };
  if (mode === 'starttls') {
    return nodemailer.createTransport({
      ...common,
      port: 587,
      secure: false,
      requireTLS: true
    });
  }
  return nodemailer.createTransport({
    ...common,
    port: 465,
    secure: true
  });
}

async function sendConfirmationEmailDetailed(registration, options = {}) {
  if (!hasValidEmailConfig()) {
    console.log(
      `[Email skipped - SMTP not configured] Registration ${registration.registrationId} (${registration.email}) tokens: ${registration.foodTokens.map((t) => t.code).join(', ')}`
    );
    return { ok: false, error: 'Gmail SMTP is not configured.' };
  }

  const { user, pass, replyTo } = getEmailCredentials();
  const baseUrl = String(options.baseUrl || '').trim().replace(/\/+$/, '');
  const passPageUrl = baseUrl ? `${baseUrl}/#register` : 'https://felecian-2k27.vercel.app/#register';

  try {
    const tokenLines = (registration.foodTokens || [])
      .map((t) => `  - ${t.code} (${t.personName})`)
      .join('\n');

    const paymentLabel = registration.paymentMethod === 'SPOT_CASH'
      ? 'On-Spot Cash'
      : (registration.paymentMethod === 'SPOT_UPI' ? 'On-Spot UPI' : 'UPI QR');

    const greetingLine = `Dear ${registration.name}, your registration and payment (${paymentLabel}) for FELECIAN-2K27 have been confirmed by the Department of ECE, Annapoorana Engineering College, Salem.`;

    const whatsappGroupLink = getWhatsAppGroupLink();

    const attachments = [];
    const logoPath = path.join(__dirname, 'public', 'aec-logo.jpg');
    let hasLogo = false;
    try {
      if (fs.existsSync(logoPath)) {
        const logoBuffer = fs.readFileSync(logoPath);
        if (logoBuffer && logoBuffer.length > 0) {
          attachments.push({
            filename: 'aec-logo.jpg',
            content: logoBuffer,
            contentType: 'image/jpeg',
            cid: 'logo',
            contentDisposition: 'inline'
          });
          hasLogo = true;
        }
      }
    } catch (_) {
      hasLogo = false;
    }

    const bannerPath = path.join(__dirname, 'public', 'ticket-banner.jpg');
    let hasBanner = false;
    try {
      if (fs.existsSync(bannerPath)) {
        const bannerBuffer = fs.readFileSync(bannerPath);
        if (bannerBuffer && bannerBuffer.length > 0) {
          attachments.push({
            filename: 'ticket-banner.jpg',
            content: bannerBuffer,
            contentType: 'image/jpeg',
            cid: 'banner',
            contentDisposition: 'inline'
          });
          hasBanner = true;
        }
      }
    } catch (_) {
      hasBanner = false;
    }

    const passQrBuffer = await QRCode.toBuffer(String(registration.registrationId), {
      width: 300,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' }
    });
    attachments.push({
      filename: 'pass-qr.png',
      content: passQrBuffer,
      contentType: 'image/png',
      cid: 'passqr',
      contentDisposition: 'inline'
    });

    const idCardHtmlBlocks = [];
    const personNamesList = (Array.isArray(registration.participantNames) && registration.participantNames.length)
      ? registration.participantNames
      : [registration.name];
    const personGendersList = Array.isArray(registration.participantGenders) ? registration.participantGenders : [];

    for (let i = 0; i < personNamesList.length; i++) {
      const personName = personNamesList[i];
      const personGender = personGendersList[i] || (i === 0 ? registration.gender : '') || 'Other';
      const personNum = i + 1;
      const cardCid = `idcard${personNum}`;
      const cardFilename = `FELECIAN-2K27-ID-${registration.registrationId}-${personNum}.png`;

      try {
        const avatarSeed = computeAvatarSeed({
          registrationId: registration.registrationId,
          personIndex: personNum,
          email: registration.email,
          name: personName
        });
        const cardBuf = await renderIdCardPngBuffer({
          registrationId: registration.registrationId,
          personName,
          email: registration.email,
          gender: personGender,
          college: registration.college,
          selectedEvents: registration.selectedEvents,
          eventsCatalog: EVENTS,
          qrValue: registration.registrationId,
          personNumber: personNum,
          avatarSeed
        });
        attachments.push({
          filename: `inline-${cardFilename}`,
          content: cardBuf,
          contentType: 'image/png',
          cid: cardCid,
          contentDisposition: 'inline'
        });
        attachments.push({
          filename: cardFilename,
          content: cardBuf,
          contentType: 'image/png',
          contentDisposition: 'attachment'
        });

        const genderLabel = personGendersList[i] || (i === 0 ? registration.gender : '');
        idCardHtmlBlocks.push(`
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:12px 0;">
            <tr>
              <td align="center" style="text-align:center;">
                <img src="cid:${cardCid}" width="320" height="480" alt="ID Card - ${escapeHtml(personName)}" style="display:block;width:320px;max-width:100%;height:auto;margin:0 auto;border-radius:14px;border:1px solid #cbd5e1;">
                <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:8px;">${escapeHtml(personName)}${genderLabel ? ` (${escapeHtml(genderLabel)})` : ''} &bull; Card ${personNum} of ${personNamesList.length}</div>
                <div style="font-size:11px;color:#64748b;margin-top:4px;">PNG file attached: ${escapeHtml(cardFilename)}</div>
              </td>
            </tr>
          </table>
        `);
      } catch (cardErr) {
        console.error('Failed to render ID card PNG for email:', cardErr.message);
      }
    }

    const foodQrBlocks = [];
    for (let i = 0; i < (registration.foodTokens || []).length; i++) {
      const tok = registration.foodTokens[i];
      const foodNum = i + 1;
      const cid = `food${foodNum}`;
      const buf = await QRCode.toBuffer(String(tok.code), {
        width: 300,
        margin: 1,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      attachments.push({
        filename: `${tok.code}.png`,
        content: buf,
        contentType: 'image/png',
        cid,
        contentDisposition: 'inline'
      });
      foodQrBlocks.push(`
        <tr>
          <td style="padding:6px 0;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="border:1px dashed #cbd5e1;border-radius:12px;background-color:#f8fafc;">
              <tr>
                <td style="padding:10px 12px;vertical-align:middle;">
                  <div style="font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:0.05em;">Food Token ${foodNum} (Snacks &amp; Lunch)</div>
                  <div style="font-family:monospace;font-size:15px;font-weight:bold;color:#0891b2;margin-top:2px;">${escapeHtml(tok.code)}</div>
                  <div style="font-size:12px;color:#334155;font-weight:600;margin-top:2px;">${escapeHtml(tok.personName)}</div>
                </td>
                <td width="92" align="right" style="padding:8px 10px;text-align:right;vertical-align:middle;">
                  <table role="presentation" cellspacing="0" cellpadding="0" align="right" bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #cbd5e1;border-radius:10px;">
                    <tr>
                      <td bgcolor="#ffffff" style="background-color:#ffffff;border-radius:10px;padding:4px;">
                        <img src="cid:${cid}" width="72" height="72" alt="Food Token ${escapeHtml(tok.code)}" style="display:block;border:0;background-color:#ffffff;">
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      `);
    }

    const textBody = [
      `FELECIAN-2K27 Registration Pass and ID Card`,
      `Department of ECE, Annapoorana Engineering College, Salem`,
      ``,
      greetingLine,
      ``,
      `Registration ID: ${registration.registrationId}`,
      `Primary Participant: ${registration.name}`,
      `College: ${registration.college}`,
      `Department / Year: ${registration.department} / ${registration.year}`,
      `Participants: ${registration.persons}`,
      `Payment Mode: ${paymentLabel}`,
      `Amount Paid: Rs ${registration.amount}`,
      registration.utrNumber ? `UPI UTR / Ref No: ${registration.utrNumber}` : '',
      `Events: ${registration.selectedEvents.join(', ')}`,
      registration.paperOrProjectTitle ? `Paper / Project Title: ${registration.paperOrProjectTitle}` : '',
      ``,
      `Participant ID card PNG files are attached to this email.`,
      `Food Tokens (valid for snacks and lunch once per token):`,
      tokenLines,
      ``,
      `View or print your pass anytime using Find My Pass: ${passPageUrl}`,
      whatsappGroupLink ? `FELECIAN-2K27 WhatsApp Group: ${whatsappGroupLink}` : '',
      ``,
      `Reporting Desk: ECE Block Ground Floor from 8:45 AM on Symposium Day.`,
      `Please keep this pass for venue entry.`
    ]
      .filter(Boolean)
      .join('\n');

    const whatsappHtmlBlock = whatsappGroupLink
      ? `
        <tr>
          <td style="padding:10px 24px 6px;text-align:center;">
            <a href="${escapeHtml(whatsappGroupLink)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#16a34a;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:10px 20px;border-radius:999px;">Join FELECIAN-2K27 WhatsApp Group</a>
          </td>
        </tr>`
      : '';

    const perforatedDivider = `
      <tr>
        <td style="padding:0;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            <tr>
              <td width="13" style="width:13px;height:24px;background-color:#eef2f7;border-radius:0 12px 12px 0;border-top:1px solid #cbd5e1;border-right:1px solid #cbd5e1;border-bottom:1px solid #cbd5e1;font-size:0;line-height:0;">&nbsp;</td>
              <td style="padding:0 8px;"><div style="border-top:2px dashed #cbd5e1;height:1px;line-height:1px;font-size:0;">&nbsp;</div></td>
              <td width="13" style="width:13px;height:24px;background-color:#eef2f7;border-radius:12px 0 0 12px;border-top:1px solid #cbd5e1;border-left:1px solid #cbd5e1;border-bottom:1px solid #cbd5e1;font-size:0;line-height:0;">&nbsp;</td>
            </tr>
          </table>
        </td>
      </tr>`;

    const htmlBody = `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#eef2f7" style="margin:0;padding:24px 12px;background-color:#eef2f7;font-family:Arial,Helvetica,sans-serif;">
        <tr>
          <td align="center">
            <table role="presentation" width="440" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="width:100%;max-width:440px;margin:0 auto;background-color:#ffffff;border:1px solid #dbe4f0;border-radius:20px;">
              ${hasBanner ? `
              <tr>
                <td style="padding:0;background-color:#ffffff;border-bottom:1px solid #e2e8f0;">
                  <img src="cid:banner" width="440" height="248" alt="Annapoorana Engineering College - FELECIAN-2K27" style="display:block;width:100%;max-width:440px;height:auto;border:0;border-radius:20px 20px 0 0;">
                </td>
              </tr>` : ''}
              <tr>
                <td style="padding:22px 22px 12px;text-align:center;background-color:#ffffff;">
                  ${hasLogo ? `<img src="cid:logo" width="54" height="54" alt="Annapoorana Engineering College Logo" style="display:block;margin:0 auto 8px;border-radius:10px;border:1px solid #e2e8f0;padding:2px;background-color:#ffffff;">` : ''}
                  <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;color:#0891b2;">Department of ECE &bull; Annapoorana Engineering College</div>
                  <div style="font-size:21px;font-weight:800;color:#0f172a;margin:4px 0;">FELECIAN-2K27</div>
                  <div style="display:inline-block;padding:4px 12px;border-radius:999px;background-color:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;font-size:11px;font-weight:700;">Confirmed Pass</div>
                </td>
              </tr>

              <tr>
                <td style="padding:6px 22px 14px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    <tr>
                      <td width="60" style="vertical-align:top;padding-right:12px;">
                        <table role="presentation" width="52" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="border:1px solid #e2e8f0;border-radius:10px;background-color:#f8fafc;">
                          <tr>
                            <td height="52" align="center" style="text-align:center;vertical-align:middle;font-weight:800;font-size:13px;color:#0891b2;">ECE</td>
                          </tr>
                        </table>
                      </td>
                      <td style="vertical-align:top;">
                        <div style="font-size:15px;font-weight:700;color:#0f172a;line-height:1.3;">FELECIAN-2K27 National Technical Symposium</div>
                        <div style="font-size:12px;color:#475569;margin-top:6px;">Date: Fri, 19 Feb 2027 &bull; 9:00 AM – 4:30 PM</div>
                        <div style="font-size:12px;color:#475569;margin-top:3px;">Venue: ECE Block &amp; Auditorium, AEC Salem</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              ${perforatedDivider}

              <tr>
                <td style="padding:12px 22px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    <tr>
                      <td style="width:50%;padding-right:10px;vertical-align:top;">
                        <div style="font-size:11px;color:#64748b;margin-bottom:4px;">Category</div>
                        <div style="font-size:13px;font-weight:800;color:#0f172a;">Symposium Pass</div>
                      </td>
                      <td style="width:25%;padding:0 10px;border-left:1px dashed #cbd5e1;vertical-align:top;">
                        <div style="font-size:11px;color:#64748b;margin-bottom:4px;">Price</div>
                        <div style="font-size:13px;font-weight:700;color:#0f172a;">Rs ${PER_HEAD}</div>
                      </td>
                      <td style="width:25%;padding-left:10px;border-left:1px dashed #cbd5e1;vertical-align:top;">
                        <div style="font-size:11px;color:#64748b;margin-bottom:4px;">Participants</div>
                        <div style="font-size:13px;font-weight:700;color:#0f172a;">${registration.persons}</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              ${perforatedDivider}

              <tr>
                <td style="padding:12px 22px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    <tr>
                      <td style="vertical-align:top;">
                        <div style="font-size:11px;color:#64748b;margin-bottom:4px;">Booking Id</div>
                        <div style="font-size:18px;font-weight:800;color:#0f172a;font-family:monospace;">${escapeHtml(registration.registrationId)}</div>
                      </td>
                      <td align="right" style="text-align:right;vertical-align:top;">
                        <div style="font-size:11px;color:#64748b;margin-bottom:4px;">Amount (${escapeHtml(paymentLabel)})</div>
                        <div style="font-size:18px;font-weight:800;color:#0891b2;">Rs ${registration.amount}</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              ${perforatedDivider}

              <tr>
                <td style="padding:16px 22px 12px;text-align:center;">
                  <div style="font-size:14px;font-weight:700;color:#0f172a;margin-bottom:10px;">1 of ${registration.persons} &bull; Gate Entry Pass</div>
                  <table role="presentation" cellspacing="0" cellpadding="0" align="center" bgcolor="#ffffff" style="margin:0 auto;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:14px;">
                    <tr>
                      <td bgcolor="#ffffff" style="background-color:#ffffff;border-radius:14px;padding:10px;">
                        <img src="cid:passqr" width="200" height="200" alt="Pass QR ${escapeHtml(registration.registrationId)}" style="display:block;border:0;background-color:#ffffff;">
                      </td>
                    </tr>
                  </table>
                  <div style="font-size:19px;font-weight:800;color:#0f172a;margin-top:12px;letter-spacing:0.02em;">${escapeHtml(registration.name)}</div>
                </td>
              </tr>

              <tr>
                <td style="padding:4px 22px 14px;">
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;">
                    <tr>
                      <td style="padding:12px 14px;font-size:13px;color:#475569;line-height:1.65;">
                        <div><strong>Phone:</strong> +91 ${escapeHtml(registration.phone)}</div>
                        <div><strong>College:</strong> ${escapeHtml(registration.college)}</div>
                        <div><strong>Department &amp; Year:</strong> ${escapeHtml(registration.department)} &bull; ${escapeHtml(registration.year)}</div>
                        <div><strong>Events:</strong> ${escapeHtml(registration.selectedEvents.join(', '))}</div>
                        ${registration.paperOrProjectTitle ? `<div><strong>Title:</strong> ${escapeHtml(registration.paperOrProjectTitle)}</div>` : ''}
                        ${registration.utrNumber ? `<div><strong>UPI UTR / Ref:</strong> <span style="font-family:monospace;">${escapeHtml(registration.utrNumber)}</span></div>` : ''}
                        <div><strong>State / City:</strong> Tamil Nadu &bull; Salem</div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              ${perforatedDivider}

              ${idCardHtmlBlocks.length > 0 ? `
              <tr>
                <td style="padding:10px 22px 12px;">
                  <div style="font-size:12px;font-weight:700;color:#0B1437;letter-spacing:0.05em;text-align:center;margin-bottom:6px;">Official Participant ID Card${idCardHtmlBlocks.length > 1 ? 's' : ''}</div>
                  ${idCardHtmlBlocks.join('')}
                </td>
              </tr>
              ${perforatedDivider}` : ''}

              <tr>
                <td style="padding:10px 22px 12px;">
                  <div style="font-size:12px;font-weight:700;color:#0891b2;letter-spacing:0.05em;text-align:center;margin-bottom:8px;">Food Tokens (Snacks &amp; Lunch)</div>
                  <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                    ${foodQrBlocks.join('')}
                  </table>
                </td>
              </tr>

              <tr>
                <td style="padding:8px 22px 4px;text-align:center;">
                  <a href="${escapeHtml(passPageUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#0B1437;color:#ffffff;text-decoration:none;font-weight:bold;font-size:13px;padding:10px 20px;border-radius:999px;">View Pass via Find My Pass</a>
                </td>
              </tr>

              ${whatsappHtmlBlock}

              <tr>
                <td style="padding:12px 22px 24px;text-align:center;">
                  <div style="font-size:12px;color:#64748b;margin-bottom:6px;">This ticket is exclusively for your team. Show this pass at ECE Block Ground Floor from 8:45 AM.</div>
                  <div style="font-size:12px;font-weight:700;color:#0891b2;">Welcome to FELECIAN-2K27.</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    `;

    const mailPayload = {
      from: `"FELECIAN-2K27 ECE" <${user}>`,
      replyTo,
      to: registration.email,
      subject: `FELECIAN-2K27 registration confirmed - ${registration.registrationId}`,
      text: textBody,
      html: htmlBody,
      headers: {
        'X-Auto-Response-Suppress': 'OOF, AutoReply'
      },
      attachments
    };

    const info = await enqueueEmailSend(async () => {
      try {
        const transporter465 = createSmtpTransporter(user, pass, 'smtps');
        return await transporter465.sendMail(mailPayload);
      } catch (primaryErr) {
        console.warn(`Primary SMTP 465 failed for ${registration.registrationId}, retrying via 587 STARTTLS:`, primaryErr.message);
        const transporter587 = createSmtpTransporter(user, pass, 'starttls');
        return await transporter587.sendMail(mailPayload);
      }
    });

    const accepted = Array.isArray(info && info.accepted) ? info.accepted : [];
    const rejected = Array.isArray(info && info.rejected) ? info.rejected : [];
    const messageId = (info && info.messageId) || '';
    const response = (info && info.response) || '';

    if (rejected.length > 0) {
      const errMsg = `Recipient rejected by SMTP: ${rejected.join(', ')}`;
      console.error('Email rejected:', registration.registrationId, { messageId, accepted, rejected, error: errMsg });
      return {
        ok: false,
        messageId,
        accepted,
        rejected,
        response,
        error: errMsg
      };
    }

    console.log('Email sent:', registration.registrationId, { messageId, accepted, rejected });
    return {
      ok: true,
      messageId,
      accepted,
      rejected,
      response
    };
  } catch (err) {
    console.error('Failed to send confirmation email:', registration.registrationId, err.code || '', err.message);
    return {
      ok: false,
      messageId: '',
      accepted: [],
      rejected: [],
      response: '',
      error: [err.code, err.message].filter(Boolean).join(': ') || 'SMTP send failed'
    };
  }
}

async function deliverAndRecordConfirmationEmail(record, req) {
  const result = await sendConfirmationEmailDetailed(record, { baseUrl: getRequestBaseUrl(req) });
  const nowIso = new Date().toISOString();
  record.emailSent = Boolean(result.ok);
  record.emailAttemptedAt = nowIso;
  record.emailAccepted = Array.isArray(result.accepted) ? result.accepted : [];
  record.emailRejected = Array.isArray(result.rejected) ? result.rejected : [];
  if (result.messageId) {
    record.emailMessageId = result.messageId;
  }
  if (result.ok) {
    record.emailSentAt = nowIso;
    record.emailError = null;
    record.emailQueuedRetry = false;
  } else {
    record.emailError = result.error || 'Failed to send email.';
    record.emailQueuedRetry = true;
  }
  const existingLogs = Array.isArray(record.emailLogs) ? record.emailLogs : [];
  record.emailLogs = [
    {
      at: nowIso,
      to: record.email,
      ok: Boolean(result.ok),
      messageId: result.messageId || '',
      accepted: record.emailAccepted,
      rejected: record.emailRejected,
      response: result.response || '',
      error: result.ok ? null : record.emailError
    },
    ...existingLogs
  ].slice(0, 10);
  await saveRegistration(record);
  return result;
}

async function sendConfirmationEmail(registration, options = {}) {
  const result = await sendConfirmationEmailDetailed(registration, options);
  return Boolean(result.ok);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ============================================================================
// BUSINESS LOGIC HELPERS
// ============================================================================
function calculateAmount(persons) {
  return persons * PER_HEAD;
}

function normalizePhone(rawPhone) {
  let digits = String(rawPhone || '').replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91') && digits.length === 13) {
    digits = digits.slice(3);
  } else if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 11) {
    digits = digits.slice(1);
  }
  return digits;
}

function normalizeGender(rawGender) {
  const g = String(rawGender || '').trim().toLowerCase();
  if (g === 'male' || g === 'm') return 'Male';
  if (g === 'female' || g === 'f') return 'Female';
  if (g === 'other' || g === 'prefer not to say' || g === 'non-binary') return 'Other';
  return '';
}

function validateOrderPayload(body, options = {}) {
  const errors = [];
  const name = String(body.name || '').trim();
  const gender = normalizeGender(body.gender) || (options.allowDefaultGender ? 'Other' : '');
  const college = String(body.college || '').trim();
  const department = String(body.department || '').trim();
  const year = String(body.year || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = normalizePhone(body.phone);
  const persons = Number(body.persons);
  const paperOrProjectTitle = String(body.paperOrProjectTitle || '').trim();
  const abstractOrLink = String(body.abstractOrLink || '').trim().slice(0, 600);

  if (!name || name.length < 2) errors.push('Participant name is required.');
  if (!gender) errors.push('Please select your gender for the ID card.');
  if (!college || college.length < 2) errors.push('College name is required.');
  if (!department) errors.push('Department is required.');
  if (!year) errors.push('Year of study is required.');

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email || !emailRegex.test(email)) {
    errors.push('Enter a valid email address.');
  }

  const phoneRegex = /^[6-9]\d{9}$/;
  if (!phone || !phoneRegex.test(phone)) {
    errors.push('Enter a valid 10-digit Indian mobile number.');
  }

  if (!Number.isInteger(persons) || persons < 1 || persons > 4) {
    errors.push('Number of persons must be between 1 and 4.');
  }

  const validEventNames = new Set(EVENTS.map((e) => e.name));
  const rawEvents = Array.isArray(body.selectedEvents) ? body.selectedEvents : [];
  const selectedEvents = [...new Set(rawEvents.map((e) => String(e).trim()).filter((e) => validEventNames.has(e)))];
  if (selectedEvents.length === 0) {
    errors.push('Select at least one event.');
  }

  let participantNames = [];
  if (Array.isArray(body.participantNames)) {
    participantNames = body.participantNames.map((n) => String(n || '').trim()).filter(Boolean);
  }
  let participantGenders = [];
  if (Array.isArray(body.participantGenders)) {
    participantGenders = body.participantGenders.map((g) => normalizeGender(g) || gender || 'Other');
  }
  if (Number.isInteger(persons) && persons >= 1 && persons <= 4) {
    if (persons === 1 && participantNames.length === 0 && name) {
      participantNames = [name];
    }
    if (participantNames.length !== persons) {
      errors.push(`Enter names for all ${persons} participant(s).`);
    }
    while (participantGenders.length < persons) {
      participantGenders.push(gender || 'Other');
    }
    participantGenders = participantGenders.slice(0, persons);
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      name,
      gender,
      college,
      department,
      year,
      email,
      phone,
      persons,
      participantNames,
      participantGenders,
      selectedEvents,
      paperOrProjectTitle,
      abstractOrLink
    }
  };
}

function safeTimingEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateRegistrationIdentity(records, record) {
  let maxNumber = 0;
  for (const r of records) {
    if (r.status !== 'PAID' || !r.registrationId) continue;
    const match = /^FEL27-(\d+)$/i.exec(String(r.registrationId));
    if (match) {
      maxNumber = Math.max(maxNumber, Number(match[1]));
    }
  }
  const nextNumber = maxNumber + 1;
  const registrationId = `FEL27-${String(nextNumber).padStart(4, '0')}`;

  const foodTokens = Array.from({ length: record.persons }, (_, idx) => ({
    code: `${registrationId}-${idx + 1}`,
    personNumber: idx + 1,
    personName: record.participantNames[idx] || `${record.name} #${idx + 1}`,
    snacksServedAt: null,
    lunchServedAt: null
  }));

  return { registrationId, foodTokens };
}

async function finalizeRegistrationPaid(orderId, paymentId) {
  const records = await loadRegistrations();
  const index = records.findIndex((r) => r.orderId === orderId);
  if (index === -1) {
    return { found: false, newlyPaid: false, record: null };
  }

  const record = records[index];
  if (record.status === 'PAID') {
    return { found: true, newlyPaid: false, record };
  }

  const { registrationId, foodTokens } = generateRegistrationIdentity(records, record);

  record.status = 'PAID';
  record.paymentMethod = record.paymentMethod || 'UPI_QR';
  record.paymentId = paymentId;
  record.registrationId = registrationId;
  record.foodTokens = foodTokens;
  record.paidAt = new Date().toISOString();
  if (record.checkedInAt === undefined) {
    record.checkedInAt = null;
  }

  await saveRegistration(record);

  return { found: true, newlyPaid: true, record };
}

function computeFoodSummary(records) {
  const paid = records.filter((r) => r.status === 'PAID');
  let tokensIssued = 0;
  let snacksServed = 0;
  let lunchServed = 0;

  for (const reg of paid) {
    const tokens = Array.isArray(reg.foodTokens) ? reg.foodTokens : [];
    tokensIssued += tokens.length;
    for (const token of tokens) {
      if (token.snacksServedAt) snacksServed += 1;
      if (token.lunchServedAt) lunchServed += 1;
    }
  }

  return { tokensIssued, snacksServed, lunchServed };
}

// ============================================================================
// ADMIN AUTH MIDDLEWARE
// ============================================================================
function requireAdminKey(req, res, next) {
  const configuredKey = process.env.ADMIN_KEY || '';
  if (!configuredKey || configuredKey.includes('change-this')) {
    return res.status(503).json({
      error: 'ADMIN_KEY is not configured properly on the server (.env).'
    });
  }

  const providedKey = req.headers['x-admin-key'] || req.query.key || '';
  if (!safeTimingEqual(providedKey, configuredKey)) {
    return res.status(401).json({ error: 'Invalid or missing admin key.' });
  }

  next();
}

// ============================================================================
// STANDARD MIDDLEWARE & STATIC FILES
// ============================================================================
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ============================================================================
// PUBLIC API ROUTES
// ============================================================================
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    storageMode: isFirestoreEnabled() ? 'firestore' : 'json'
  });
});

app.get('/api/events', (req, res) => {
  const upi = getUpiConfig();
  res.json({
    perHead: PER_HEAD,
    upiConfigured: upi.configured,
    upiId: upi.upiId,
    upiName: upi.upiName,
    whatsappGroupLink: getWhatsAppGroupLink(),
    events: EVENTS
  });
});

app.post('/api/upi/initiate', async (req, res) => {
  const validation = validateOrderPayload(req.body || {});
  if (!validation.valid) {
    return res.status(400).json({ error: validation.errors[0], errors: validation.errors });
  }

  const data = validation.data;
  const records = await loadRegistrations();

  const existingPaid = records.find(
    (r) => r.status === 'PAID' && (r.email === data.email || r.phone === data.phone)
  );
  if (existingPaid) {
    return res.status(409).json({
      error: 'A confirmed registration already exists with this email or WhatsApp number. Use "Find My Pass" to view it.'
    });
  }

  const existingPending = records.find(
    (r) => r.status === 'PENDING_UPI' && (r.email === data.email || r.phone === data.phone)
  );
  if (existingPending) {
    return res.status(409).json({
      error: `A UPI payment (Ref: ${existingPending.orderId}, UTR: ${existingPending.utrNumber || existingPending.paymentId}) is already pending verification for this email or WhatsApp number.`
    });
  }

  const upi = getUpiConfig();
  if (!upi.configured) {
    return res.status(503).json({
      error: 'Organizer UPI ID is not configured in .env yet. Please set UPI_ID (e.g. yourname@ybl) and restart the server.'
    });
  }

  const amount = calculateAmount(data.persons);
  const txnNote = `FELECIAN27 ${data.phone.slice(-4)}`;
  const upiUri = buildUpiUri(upi.upiId, upi.upiName, amount, txnNote);

  return res.json({
    ok: true,
    amount,
    upiId: upi.upiId,
    upiName: upi.upiName,
    txnNote,
    upiUri
  });
});

app.post('/api/upi/submit', async (req, res) => {
  const validation = validateOrderPayload(req.body || {});
  if (!validation.valid) {
    return res.status(400).json({ error: validation.errors[0], errors: validation.errors });
  }

  const upi = getUpiConfig();
  if (!upi.configured) {
    return res.status(503).json({
      error: 'Organizer UPI ID is not configured on the server.'
    });
  }

  const utrNumber = normalizeUtr(req.body && req.body.utrNumber);
  if (!/^[A-Z0-9]{10,24}$/.test(utrNumber)) {
    return res.status(400).json({
      error: 'Enter a valid 12-digit UPI UTR / Transaction Reference ID (10–24 alphanumeric characters, no spaces).'
    });
  }

  const data = validation.data;
  const records = await loadRegistrations();

  const existingPaid = records.find(
    (r) => r.status === 'PAID' && (r.email === data.email || r.phone === data.phone)
  );
  if (existingPaid) {
    return res.status(409).json({
      error: 'A confirmed registration already exists with this email or WhatsApp number.'
    });
  }

  const existingPending = records.find(
    (r) => r.status === 'PENDING_UPI' && (r.email === data.email || r.phone === data.phone)
  );
  if (existingPending) {
    return res.status(409).json({
      error: `Your payment (UTR: ${existingPending.utrNumber || existingPending.paymentId}) is already submitted and awaiting verification.`
    });
  }

  const duplicateUtr = records.find(
    (r) =>
      (r.status === 'PAID' || r.status === 'PENDING_UPI') &&
      normalizeUtr(r.utrNumber || r.paymentId) === utrNumber
  );
  if (duplicateUtr) {
    return res.status(409).json({
      error: 'This UTR / Transaction Reference ID has already been used for another registration.'
    });
  }

  const paymentMethod = 'UPI_QR';
  const amount = calculateAmount(data.persons);
  const now = new Date().toISOString();
  const orderId = `UPI_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;

  const newRecord = {
    orderId,
    status: 'PAID',
    amount,
    name: data.name,
    gender: data.gender,
    college: data.college,
    department: data.department,
    year: data.year,
    email: data.email,
    phone: data.phone,
    selectedEvents: data.selectedEvents,
    persons: data.persons,
    participantNames: data.participantNames,
    participantGenders: data.participantGenders,
    paperOrProjectTitle: data.paperOrProjectTitle,
    abstractOrLink: data.abstractOrLink,
    paymentMethod,
    paymentId: utrNumber,
    utrNumber,
    registrationId: null,
    foodTokens: [],
    checkedInAt: null,
    createdAt: now,
    paidAt: now
  };

  const { registrationId, foodTokens } = generateRegistrationIdentity(records, newRecord);
  newRecord.registrationId = registrationId;
  newRecord.foodTokens = foodTokens;

  await saveRegistration(newRecord);

  const emailResult = await deliverAndRecordConfirmationEmail(newRecord, req);

  return res.status(201).json({
    ok: true,
    verified: true,
    status: 'PAID',
    referenceId: orderId,
    utrNumber,
    paymentMethod,
    registrationId: newRecord.registrationId,
    name: newRecord.name,
    gender: newRecord.gender,
    college: newRecord.college,
    department: newRecord.department,
    year: newRecord.year,
    email: newRecord.email,
    phone: newRecord.phone,
    persons: newRecord.persons,
    participantNames: newRecord.participantNames,
    participantGenders: newRecord.participantGenders,
    amount: newRecord.amount,
    selectedEvents: newRecord.selectedEvents,
    paperOrProjectTitle: newRecord.paperOrProjectTitle,
    abstractOrLink: newRecord.abstractOrLink || '',
    foodTokens: newRecord.foodTokens,
    checkedInAt: newRecord.checkedInAt || null,
    emailSent: emailResult.ok,
    emailError: emailResult.ok ? null : (emailResult.error || null)
  });
});

app.post('/api/lookup-pass', async (req, res) => {
  const rawQuery = String((req.body && req.body.identifier) || '').trim();
  const phone = normalizePhone(req.body && req.body.phone);

  if (!rawQuery || !/^[6-9]\d{9}$/.test(phone)) {
    return res.status(400).json({
      error: 'Enter your Registration ID, Reference ID, or Email along with your registered 10-digit WhatsApp number.'
    });
  }

  const queryUpper = rawQuery.toUpperCase();
  const queryLower = rawQuery.toLowerCase();
  const records = await loadRegistrations();

  const match = records.find(
    (r) =>
      r.status === 'PAID' &&
      r.phone === phone &&
      (String(r.registrationId || '').toUpperCase() === queryUpper ||
        String(r.orderId || '').toUpperCase() === queryUpper ||
        String(r.email || '').toLowerCase() === queryLower)
  );

  if (match) {
    const resultsByEvent = await loadEventResults();
    const awards = getAwardsForRegistration(match.registrationId, resultsByEvent);
    return res.json({
      verified: true,
      registrationId: match.registrationId,
      name: match.name,
      gender: match.gender || 'Other',
      college: match.college,
      department: match.department,
      year: match.year,
      email: match.email,
      phone: match.phone,
      persons: match.persons,
      participantNames: match.participantNames,
      participantGenders: match.participantGenders || [],
      amount: match.amount,
      selectedEvents: match.selectedEvents,
      paperOrProjectTitle: match.paperOrProjectTitle,
      abstractOrLink: match.abstractOrLink || '',
      foodTokens: match.foodTokens,
      checkedInAt: match.checkedInAt || null,
      paidAt: match.paidAt,
      awards,
      emailSent: Boolean(match.emailSent)
    });
  }

  const pendingMatch = records.find(
    (r) =>
      r.status === 'PENDING_UPI' &&
      r.phone === phone &&
      (String(r.orderId || '').toUpperCase() === queryUpper ||
        String(r.utrNumber || '').toUpperCase() === queryUpper ||
        String(r.email || '').toLowerCase() === queryLower)
  );

  if (pendingMatch) {
    return res.json({
      verified: false,
      pending: true,
      referenceId: pendingMatch.orderId,
      utrNumber: pendingMatch.utrNumber || pendingMatch.paymentId,
      paymentMethod: pendingMatch.paymentMethod,
      amount: pendingMatch.amount,
      name: pendingMatch.name,
      email: pendingMatch.email,
      phone: pendingMatch.phone,
      persons: pendingMatch.persons,
      selectedEvents: pendingMatch.selectedEvents,
      message: 'Your UPI payment is still pending coordinator verification. Please check back in a few minutes.'
    });
  }

  const rejectedMatch = records.find(
    (r) =>
      r.status === 'REJECTED' &&
      r.phone === phone &&
      (String(r.orderId || '').toUpperCase() === queryUpper ||
        String(r.email || '').toLowerCase() === queryLower)
  );

  if (rejectedMatch) {
    return res.status(404).json({
      error: `Previous UPI submission (${rejectedMatch.utrNumber || rejectedMatch.orderId}) could not be verified: ${rejectedMatch.rejectionReason || 'UTR mismatch'}. You can submit a new registration or contact the coordinators.`
    });
  }

  return res.status(404).json({
    error: 'No confirmed or pending registration matched that ID/Email and WhatsApp number.'
  });
});

app.get('/api/id-card/:regId', async (req, res) => {
  const regId = String(req.params.regId || '').trim().toUpperCase();
  const personNum = Math.max(1, Number(req.query.person) || 1);
  const phone = normalizePhone(req.query.phone);
  const providedKey = req.headers['x-admin-key'] || req.query.key || '';
  const configuredKey = process.env.ADMIN_KEY || '';
  const isAdmin = Boolean(configuredKey) && !configuredKey.includes('change-this') && safeTimingEqual(providedKey, configuredKey);

  if (!regId) {
    return res.status(400).json({ error: 'Registration ID is required.' });
  }

  const records = await loadRegistrations();
  const match = records.find(
    (r) =>
      r.status === 'PAID' &&
      String(r.registrationId || '').toUpperCase() === regId &&
      (isAdmin || (phone && r.phone === phone))
  );

  if (!match) {
    return res.status(404).json({ error: 'ID Card not found or unauthorized.' });
  }

  const names = (Array.isArray(match.participantNames) && match.participantNames.length)
    ? match.participantNames
    : [match.name];
  const genders = Array.isArray(match.participantGenders) ? match.participantGenders : [];
  const idx = Math.min(personNum - 1, names.length - 1);
  const personName = names[idx] || match.name;
  const personGender = genders[idx] || (idx === 0 ? match.gender : '') || 'Other';
  const format = String(req.query.format || 'png').trim().toLowerCase();

  try {
    const avatarSeed = computeAvatarSeed({
      registrationId: match.registrationId,
      personIndex: idx + 1,
      email: match.email,
      name: personName
    });
    const cardPayload = {
      registrationId: match.registrationId,
      personName,
      email: match.email,
      gender: personGender,
      college: match.college,
      selectedEvents: match.selectedEvents,
      eventsCatalog: EVENTS,
      qrValue: match.registrationId,
      personNumber: idx + 1,
      avatarSeed
    };
    res.setHeader('Cache-Control', 'no-store');
    if (format === 'svg') {
      const svgMarkup = buildParticipantCardSvg(cardPayload);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      if (String(req.query.download || '') === '1') {
        res.setHeader('Content-Disposition', `attachment; filename="FELECIAN-2K27-ID-${match.registrationId}-${idx + 1}.svg"`);
      }
      return res.send(svgMarkup);
    }
    const pngBuffer = await renderIdCardPngBuffer(cardPayload);
    res.setHeader('Content-Type', 'image/png');
    if (String(req.query.download || '') === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="FELECIAN-2K27-ID-${match.registrationId}-${idx + 1}.png"`);
    }
    return res.send(pngBuffer);
  } catch (err) {
    console.error('Failed to generate ID card:', err);
    return res.status(500).json({ error: 'Failed to generate ID Card.' });
  }
});

// ============================================================================
// ADMIN & FOOD COUNTER API ROUTES
// ============================================================================
app.get('/api/admin/registrations', requireAdminKey, async (req, res) => {
  const records = await loadRegistrations();
  const paid = records
    .filter((r) => r.status === 'PAID')
    .sort((a, b) => new Date(b.paidAt || b.createdAt) - new Date(a.paidAt || a.createdAt));

  const pendingRegistrations = records
    .filter((r) => r.status === 'PENDING_UPI')
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const eventCounts = {};
  for (const evt of EVENTS) {
    eventCounts[evt.name] = 0;
  }

  let totalParticipants = 0;
  let totalRevenue = 0;
  let checkedInCount = 0;

  const emailLogs = [];
  for (const reg of paid) {
    totalParticipants += Number(reg.persons || 1);
    totalRevenue += Number(reg.amount || 0);
    if (reg.checkedInAt) checkedInCount += 1;
    for (const evtName of reg.selectedEvents || []) {
      if (Object.prototype.hasOwnProperty.call(eventCounts, evtName)) {
        eventCounts[evtName] += 1;
      } else {
        eventCounts[evtName] = 1;
      }
    }
    const logs = Array.isArray(reg.emailLogs) ? reg.emailLogs : [];
    for (const entry of logs) {
      emailLogs.push({
        registrationId: reg.registrationId,
        name: reg.name,
        ...entry
      });
    }
  }
  emailLogs.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

  res.json({
    storageMode: isFirestoreEnabled() ? 'firestore' : 'json',
    emailConfigured: hasValidEmailConfig(),
    paidCount: paid.length,
    pendingCount: pendingRegistrations.length,
    totalParticipants,
    totalRevenue,
    checkedInCount,
    eventCounts,
    pendingRegistrations,
    registrations: paid,
    emailLogs: emailLogs.slice(0, 100)
  });
});

app.post('/api/admin/approve-upi', requireAdminKey, async (req, res) => {
  const orderId = String((req.body && req.body.orderId) || '').trim();
  if (!orderId) {
    return res.status(400).json({ ok: false, error: 'Order / Reference ID is required.' });
  }

  const records = await loadRegistrations();
  const target = records.find((r) => r.orderId === orderId);
  if (!target) {
    return res.status(404).json({ ok: false, error: 'Pending UPI registration not found.' });
  }

  if (target.status === 'PAID') {
    return res.json({ ok: true, emailSent: false, registration: target });
  }

  if (target.status !== 'PENDING_UPI') {
    return res.status(409).json({ ok: false, error: `Cannot approve registration in status "${target.status}".` });
  }

  const conflict = records.find(
    (r) =>
      r.orderId !== orderId &&
      r.status === 'PAID' &&
      (r.email === target.email || r.phone === target.phone)
  );
  if (conflict) {
    return res.status(409).json({
      ok: false,
      error: `Another confirmed registration (${conflict.registrationId}) already exists for this email or phone.`
    });
  }

  const result = await finalizeRegistrationPaid(orderId, target.utrNumber || target.paymentId || orderId);
  if (!result.found || !result.record) {
    return res.status(404).json({ ok: false, error: 'Failed to finalize registration.' });
  }

  let emailResult = { ok: false, error: null };
  if (result.newlyPaid) {
    emailResult = await deliverAndRecordConfirmationEmail(result.record, req);
  }

  return res.json({
    ok: true,
    emailConfigured: hasValidEmailConfig(),
    emailSent: emailResult.ok,
    emailError: emailResult.ok ? null : (emailResult.error || null),
    registration: result.record
  });
});

app.post('/api/admin/resend-email', requireAdminKey, async (req, res) => {
  const regId = String((req.body && req.body.registrationId) || '').trim().toUpperCase();
  if (!regId) {
    return res.status(400).json({ ok: false, error: 'Registration ID is required.' });
  }
  if (!hasValidEmailConfig()) {
    return res.status(503).json({
      ok: false,
      error: 'Gmail SMTP is not configured in .env yet (set GMAIL_USER and GMAIL_APP_PASSWORD).'
    });
  }

  const records = await loadRegistrations();
  const reg = records.find(
    (r) => r.status === 'PAID' && String(r.registrationId || '').toUpperCase() === regId
  );
  if (!reg) {
    return res.status(404).json({ ok: false, error: `Paid registration "${regId}" not found.` });
  }

  const emailResult = await deliverAndRecordConfirmationEmail(reg, req);
  if (!emailResult.ok) {
    return res.status(502).json({
      ok: false,
      error: `Failed to send email via Gmail SMTP: ${emailResult.error || 'Check GMAIL_USER and GMAIL_APP_PASSWORD.'}`
    });
  }

  return res.json({
    ok: true,
    emailSent: true,
    email: reg.email,
    registrationId: reg.registrationId,
    messageId: emailResult.messageId || '',
    accepted: emailResult.accepted || [],
    rejected: emailResult.rejected || []
  });
});

app.post('/api/admin/resend-pending-emails', requireAdminKey, async (req, res) => {
  if (!hasValidEmailConfig()) {
    return res.status(503).json({
      ok: false,
      error: 'Gmail SMTP is not configured in .env yet (set GMAIL_USER and GMAIL_APP_PASSWORD).'
    });
  }

  const includeAll = Boolean(req.body && req.body.includeAll);
  const records = await loadRegistrations();
  const targets = records
    .filter((r) => r.status === 'PAID' && (includeAll || r.emailSent !== true))
    .sort((a, b) => new Date(a.paidAt || a.createdAt) - new Date(b.paidAt || b.createdAt));

  const results = [];
  let sentCount = 0;
  let failedCount = 0;

  for (let i = 0; i < targets.length; i++) {
    const reg = targets[i];
    const emailResult = await deliverAndRecordConfirmationEmail(reg, req);
    if (emailResult.ok) {
      sentCount += 1;
    } else {
      failedCount += 1;
    }
    results.push({
      registrationId: reg.registrationId,
      email: reg.email,
      ok: emailResult.ok,
      messageId: emailResult.messageId || '',
      accepted: emailResult.accepted || [],
      rejected: emailResult.rejected || [],
      error: emailResult.ok ? null : (emailResult.error || 'Failed')
    });
  }

  return res.json({
    ok: true,
    attempted: targets.length,
    sentCount,
    failedCount,
    results
  });
});

app.post('/api/admin/reject-upi', requireAdminKey, async (req, res) => {
  const orderId = String((req.body && req.body.orderId) || '').trim();
  const reason = String((req.body && req.body.reason) || '').trim().slice(0, 200);
  if (!orderId) {
    return res.status(400).json({ ok: false, error: 'Order / Reference ID is required.' });
  }

  const records = await loadRegistrations();
  const index = records.findIndex((r) => r.orderId === orderId);
  if (index === -1) {
    return res.status(404).json({ ok: false, error: 'Registration not found.' });
  }

  const record = records[index];
  if (record.status === 'PAID') {
    return res.status(409).json({ ok: false, error: 'Cannot reject an already approved registration.' });
  }

  record.status = 'REJECTED';
  record.rejectedAt = new Date().toISOString();
  record.rejectionReason = reason || 'UTR could not be verified';
  await saveRegistration(record);

  return res.json({ ok: true, registration: record });
});

app.post('/api/admin/revoke-pass', requireAdminKey, async (req, res) => {
  const regId = String((req.body && req.body.registrationId) || '').trim().toUpperCase();
  const reason = String((req.body && req.body.reason) || '').trim().slice(0, 200);
  if (!regId) {
    return res.status(400).json({ ok: false, error: 'Registration ID is required.' });
  }

  const records = await loadRegistrations();
  const index = records.findIndex(
    (r) => r.status === 'PAID' && String(r.registrationId || '').toUpperCase() === regId
  );
  if (index === -1) {
    return res.status(404).json({ ok: false, error: `Registration "${regId}" not found.` });
  }

  const record = records[index];
  record.status = 'REJECTED';
  record.rejectedAt = new Date().toISOString();
  record.rejectionReason = reason || 'Revoked by admin (UTR verification failed)';
  await saveRegistration(record);

  return res.json({ ok: true, registrationId: regId });
});

app.post('/api/admin/spot-register', requireAdminKey, async (req, res) => {
  const validation = validateOrderPayload(req.body || {}, { allowDefaultGender: true });
  if (!validation.valid) {
    return res.status(400).json({ error: validation.errors[0], errors: validation.errors });
  }

  const paymentMethodRaw = String((req.body && req.body.paymentMethod) || 'SPOT_CASH').trim().toUpperCase();
  const paymentMethod = paymentMethodRaw === 'SPOT_UPI' ? 'SPOT_UPI' : 'SPOT_CASH';
  const checkInNow = Boolean(req.body && req.body.checkInNow);
  const data = validation.data;
  const records = await loadRegistrations();

  const duplicate = records.find(
    (r) =>
      r.status === 'PAID' &&
      (r.email === data.email || r.phone === data.phone)
  );
  if (duplicate) {
    return res.status(409).json({
      error: `Already registered (${duplicate.registrationId}) with this email or phone.`
    });
  }

  const now = new Date().toISOString();
  const amount = data.persons * PER_HEAD;
  const draftRecord = {
    orderId: `SPOT_ORD_${Date.now()}`,
    status: 'PAID',
    paymentMethod,
    amount,
    name: data.name,
    gender: data.gender,
    college: data.college,
    department: data.department,
    year: data.year,
    email: data.email,
    phone: data.phone,
    selectedEvents: data.selectedEvents,
    persons: data.persons,
    participantNames: data.participantNames,
    participantGenders: data.participantGenders,
    paperOrProjectTitle: data.paperOrProjectTitle,
    abstractOrLink: data.abstractOrLink,
    paymentId: `${paymentMethod}_${Date.now()}`,
    registrationId: null,
    foodTokens: [],
    checkedInAt: checkInNow ? now : null,
    createdAt: now,
    paidAt: now
  };

  const { registrationId, foodTokens } = generateRegistrationIdentity(records, draftRecord);
  draftRecord.registrationId = registrationId;
  draftRecord.foodTokens = foodTokens;

  await saveRegistration(draftRecord);

  const emailResult = await deliverAndRecordConfirmationEmail(draftRecord, req);
  return res.status(201).json({
    ok: true,
    emailSent: emailResult.ok,
    emailError: emailResult.ok ? null : (emailResult.error || null),
    registration: draftRecord
  });
});

app.post('/api/admin/checkin', requireAdminKey, async (req, res) => {
  const regId = String((req.body && req.body.registrationId) || '').trim().toUpperCase();
  const action = String((req.body && req.body.action) || 'toggle').trim().toLowerCase();

  if (!regId) {
    return res.status(400).json({ ok: false, error: 'Registration ID is required.' });
  }

  const records = await loadRegistrations();
  const index = records.findIndex(
    (r) => r.status === 'PAID' && String(r.registrationId || '').toUpperCase() === regId
  );

  if (index === -1) {
    return res.status(404).json({ ok: false, error: `Registration "${regId}" not found.` });
  }

  const record = records[index];
  if (action === 'checkin') {
    if (!record.checkedInAt) record.checkedInAt = new Date().toISOString();
  } else if (action === 'undo') {
    record.checkedInAt = null;
  } else {
    record.checkedInAt = record.checkedInAt ? null : new Date().toISOString();
  }

  await saveRegistration(record);

  const checkedInCount = records.filter((r) => r.status === 'PAID' && r.checkedInAt).length;
  return res.json({
    ok: true,
    checkedInCount,
    registration: record
  });
});

app.get('/api/admin/lookup-tokens', requireAdminKey, async (req, res) => {
  const regId = String(req.query.regId || '').trim().toUpperCase();
  if (!regId) {
    return res.status(400).json({ ok: false, error: 'Registration ID is required.' });
  }
  const records = await loadRegistrations();
  const reg = records.find(
    (r) => r.status === 'PAID' && String(r.registrationId || '').toUpperCase() === regId
  );
  if (!reg) {
    return res.status(404).json({ ok: false, error: `No paid registration found for "${regId}".` });
  }
  return res.json({
    ok: true,
    registrationId: reg.registrationId,
    name: reg.name,
    college: reg.college,
    foodTokens: reg.foodTokens || []
  });
});

app.get('/api/admin/export.csv', requireAdminKey, async (req, res) => {
  const records = await loadRegistrations();
  const paid = records
    .filter((r) => r.status === 'PAID')
    .sort((a, b) => (a.registrationId || '').localeCompare(b.registrationId || ''));

  const headers = [
    'Registration ID',
    'Name',
    'Gender',
    'College',
    'Department',
    'Year',
    'Email',
    'Phone',
    'Persons',
    'Participant Names',
    'Selected Events',
    'Paper or Project Title',
    'Abstract / Drive Link',
    'Payment Method',
    'Amount (INR)',
    'Food Tokens',
    'Checked In At',
    'Order ID',
    'Payment ID',
    'Created At',
    'Paid At'
  ];

  const csvCell = (val) => {
    const str = String(val == null ? '' : val);
    return `"${str.replace(/"/g, '""')}"`;
  };

  const rows = paid.map((r) =>
    [
      r.registrationId,
      r.name,
      r.gender || '',
      r.college,
      r.department,
      r.year,
      r.email,
      r.phone,
      r.persons,
      (r.participantNames || []).join('; '),
      (r.selectedEvents || []).join('; '),
      r.paperOrProjectTitle || '',
      r.abstractOrLink || '',
      r.paymentMethod || 'UPI_QR',
      r.amount,
      (r.foodTokens || []).map((t) => t.code).join('; '),
      r.checkedInAt || '',
      r.orderId,
      r.paymentId,
      r.createdAt,
      r.paidAt || ''
    ]
      .map(csvCell)
      .join(',')
  );

  // Prefix UTF-8 BOM so Microsoft Excel renders UTF-8 cleanly
  const csvContent = '\uFEFF' + [headers.map(csvCell).join(','), ...rows].join('\r\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="felecian-2k27-registrations.csv"');
  res.send(csvContent);
});

app.get('/api/admin/food-summary', requireAdminKey, async (req, res) => {
  const records = await loadRegistrations();
  const summary = computeFoodSummary(records);
  res.json(summary);
});

app.post('/api/admin/serve', requireAdminKey, async (req, res) => {
  const rawCode = String((req.body && req.body.tokenCode) || '').trim().toUpperCase();
  const meal = String((req.body && req.body.meal) || '').trim().toLowerCase();

  if (!rawCode) {
    return res.status(400).json({ ok: false, message: 'Enter a food token code.' });
  }
  if (meal !== 'snacks' && meal !== 'lunch') {
    return res.status(400).json({ ok: false, message: 'Meal must be either "snacks" or "lunch".' });
  }

  const records = await loadRegistrations();
  let matchedReg = null;
  let matchedToken = null;

  for (const reg of records) {
    if (reg.status !== 'PAID' || !Array.isArray(reg.foodTokens)) continue;
    const tok = reg.foodTokens.find((t) => String(t.code).toUpperCase() === rawCode);
    if (tok) {
      matchedReg = reg;
      matchedToken = tok;
      break;
    }
  }

  if (!matchedToken || !matchedReg) {
    return res.status(404).json({
      ok: false,
      message: `Invalid token "${rawCode}". Do not serve.`,
      summary: computeFoodSummary(records)
    });
  }

  const field = meal === 'snacks' ? 'snacksServedAt' : 'lunchServedAt';
  const mealLabel = meal === 'snacks' ? 'Snacks' : 'Lunch';

  if (matchedToken[field]) {
    const servedTime = new Date(matchedToken[field]).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit'
    });
    return res.status(409).json({
      ok: false,
      message: `${mealLabel} already served for ${matchedToken.code} (${matchedToken.personName}) at ${servedTime}. Do not serve again.`,
      token: matchedToken,
      registrationId: matchedReg.registrationId,
      summary: computeFoodSummary(records)
    });
  }

  const now = new Date().toISOString();
  matchedToken[field] = now;
  await saveRegistration(matchedReg);

  return res.json({
    ok: true,
    message: `${mealLabel} served to ${matchedToken.personName} (${matchedToken.code}).`,
    token: matchedToken,
    registrationId: matchedReg.registrationId,
    meal,
    servedAt: now,
    summary: computeFoodSummary(records)
  });
});

// ============================================================================
// LIVE EVENT RESULTS ROUTES
// ============================================================================
app.get('/api/results', async (req, res) => {
  try {
    const byEvent = await loadEventResults();
    const results = EVENTS.map((evt) => {
      const entry = byEvent[evt.name];
      const winners = entry && Array.isArray(entry.winners)
        ? entry.winners.filter((w) => String(w.winnerName || '').trim())
        : [];
      return {
        no: evt.no,
        eventName: evt.name,
        eventType: evt.type,
        category: evt.category,
        updatedAt: (entry && entry.updatedAt) || null,
        winners
      };
    });
    res.json({ results });
  } catch (err) {
    console.error('Failed to load results:', err);
    res.status(500).json({ error: 'Unable to load event results.' });
  }
});

app.post('/api/admin/results', requireAdminKey, async (req, res) => {
  const eventName = String((req.body && req.body.eventName) || '').trim();
  const validEvent = EVENTS.find((e) => e.name === eventName);
  if (!validEvent) {
    return res.status(400).json({ ok: false, error: 'Select a valid symposium event.' });
  }

  const clear = Boolean(req.body && req.body.clear);
  const byEvent = await loadEventResults();

  if (clear) {
    delete byEvent[validEvent.name];
    await saveEventResults(byEvent);
    return res.json({ ok: true, eventName: validEvent.name, cleared: true, results: byEvent });
  }

  const rawWinners = Array.isArray(req.body && req.body.winners) ? req.body.winners : [];
  const allowedPositions = ['1st', '2nd', '3rd'];
  const records = await loadRegistrations();
  const paidByRegId = new Map(
    records
      .filter((r) => r.status === 'PAID' && r.registrationId)
      .map((r) => [String(r.registrationId).toUpperCase(), r])
  );

  const normalizedWinners = [];
  for (const pos of allowedPositions) {
    const item = rawWinners.find((w) => String(w && w.position) === pos) || {};
    const regId = String(item.registrationId || '').trim().toUpperCase();
    const matchedReg = regId ? paidByRegId.get(regId) : null;
    const winnerName = String(item.winnerName || (matchedReg ? matchedReg.name : '')).trim();
    const college = String(item.college || (matchedReg ? matchedReg.college : '')).trim();

    if (winnerName) {
      normalizedWinners.push({
        position: pos,
        registrationId: regId,
        winnerName,
        college
      });
    }
  }

  if (normalizedWinners.length === 0) {
    return res.status(400).json({
      ok: false,
      error: 'Enter at least one winner (1st, 2nd, or 3rd place) or click Clear Results.'
    });
  }

  byEvent[validEvent.name] = {
    eventName: validEvent.name,
    updatedAt: new Date().toISOString(),
    winners: normalizedWinners
  };

  await saveEventResults(byEvent);
  return res.json({
    ok: true,
    eventName: validEvent.name,
    entry: byEvent[validEvent.name],
    results: byEvent
  });
});

// ============================================================================
// START SERVER (Local Node) OR EXPORT APP (Vercel Serverless)
// ============================================================================
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`FELECIAN-2K27 portal running on http://localhost:${PORT}`);
    console.log(`Admin dashboard: http://localhost:${PORT}/admin.html`);
    console.log(`Food counter:    http://localhost:${PORT}/food.html`);
  });
}

module.exports = app;
