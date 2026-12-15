const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { computeAvatarSeed, resolveGender } = require('./card');
const { cardLight, CARD_EVENT_INFO } = require('./card-light');

const ROOT_DIR = path.resolve(__dirname, '..');
const LOGO_PATH = path.join(ROOT_DIR, 'public', 'aec-logo.jpg');
const FONT_CANDIDATES = [
  path.join(ROOT_DIR, 'fonts', 'Manrope-Regular.ttf'),
  path.join(ROOT_DIR, 'fonts', 'Manrope-Bold.ttf')
];

const FALLBACK_EVENT_TYPES = {
  'technical-vision': 'Paper Presentation',
  'technical vision': 'Paper Presentation',
  'paper presentation': 'Paper Presentation',
  'innovation-arena': 'Project Expo',
  'innovation arena': 'Project Expo',
  'project expo': 'Project Expo',
  'circuit-clash': 'Circuit Debugging',
  'circuit clash': 'Circuit Debugging',
  'circuit debugging': 'Circuit Debugging',
  'technical-brainwave': 'Technical Quiz',
  'technical brainwave': 'Technical Quiz',
  'technical quiz': 'Technical Quiz',
  'code-the-chip': 'Embedded Coding',
  'code the chip': 'Embedded Coding',
  'embedded coding': 'Embedded Coding',
  'signal-hunt': 'Tech Treasure Hunt',
  'signal hunt': 'Tech Treasure Hunt',
  'tech treasure hunt': 'Tech Treasure Hunt',
  'frequency-fusion': 'Connections / Rapid Fire',
  'frequency fusion': 'Connections / Rapid Fire',
  'connections / rapid fire': 'Connections / Rapid Fire',
  'meme-o-tronics': 'Meme Creation',
  'meme-o-tronics': 'Meme Creation',
  'meme creation': 'Meme Creation'
};

let cachedLogoDataUri = null;
function getLogoDataUri() {
  if (cachedLogoDataUri !== null) return cachedLogoDataUri;
  try {
    const buf = fs.readFileSync(LOGO_PATH);
    cachedLogoDataUri = buf && buf.length ? `data:image/jpeg;base64,${buf.toString('base64')}` : '';
  } catch (_) {
    cachedLogoDataUri = '';
  }
  return cachedLogoDataUri;
}

function getFontFiles() {
  return FONT_CANDIDATES.filter((p) => {
    try {
      return fs.existsSync(p);
    } catch (_) {
      return false;
    }
  });
}

function resolveEventTypeNames(selectedEvents, eventsCatalog = []) {
  const catalogMap = new Map();
  if (Array.isArray(eventsCatalog)) {
    for (const ev of eventsCatalog) {
      if (!ev || !ev.type) continue;
      if (ev.id) catalogMap.set(String(ev.id).trim().toLowerCase(), ev.type);
      if (ev.name) catalogMap.set(String(ev.name).trim().toLowerCase(), ev.type);
      if (ev.type) catalogMap.set(String(ev.type).trim().toLowerCase(), ev.type);
    }
  }

  const list = Array.isArray(selectedEvents)
    ? selectedEvents
    : String(selectedEvents || '').split(',').map((s) => s.trim()).filter(Boolean);

  const seen = new Set();
  const out = [];
  for (const item of list) {
    const raw = String(item || '').trim();
    if (!raw) continue;
    const key = raw.toLowerCase();
    const mapped = catalogMap.get(key) || FALLBACK_EVENT_TYPES[key] || raw;
    if (!seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

function buildParticipantCardSvg({
  registrationId,
  personName,
  email,
  gender,
  college,
  selectedEvents,
  eventsCatalog,
  qrValue,
  personNumber = 1,
  avatarSeed,
  logoDataUri,
  shirt,
  config = CARD_EVENT_INFO
} = {}) {
  const seed = avatarSeed || computeAvatarSeed({
    registrationId,
    personIndex: personNumber,
    email,
    name: personName
  });

  if (typeof seed !== 'string' || !seed.trim()) {
    throw new Error('Cannot generate participant ID card without a non-empty seed.');
  }

  // Only person 1 uses the explicit form gender if male/female; others or 'Other'/unknown resolve from seed
  const explicitOrSeededGender = resolveGender(gender, seed);
  const eventNames = resolveEventTypeNames(selectedEvents, eventsCatalog);
  const resolvedLogo = logoDataUri !== undefined ? logoDataUri : getLogoDataUri();

  return cardLight({
    name: personName || 'Participant',
    college: college || '—',
    regId: registrationId || 'FEL27-0000',
    eventNames,
    gender: explicitOrSeededGender,
    seed,
    logoDataUri: resolvedLogo,
    shirt,
    qrValue: qrValue || registrationId,
    config
  });
}

async function renderIdCardPngBuffer(options = {}) {
  const svg = buildParticipantCardSvg(options);
  const fontFiles = getFontFiles();
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1200 },
    font: {
      fontFiles,
      loadSystemFonts: false,
      defaultFontFamily: 'Manrope'
    }
  });
  return resvg.render().asPng();
}

module.exports = {
  CARD_EVENT_INFO,
  computeAvatarSeed,
  resolveEventTypeNames,
  getLogoDataUri,
  buildParticipantCardSvg,
  renderIdCardPngBuffer
};
