const { avatar, qrSvg, resolveGender } = require('./card');

/**
 * Single place to edit symposium date, time and venue printed on ID cards.
 */
const CARD_EVENT_INFO = Object.freeze({
  date: 'Fri, 19 Feb 2027',
  time: '9:00 AM – 4:30 PM',
  venue: 'ECE Block & Auditorium',
  venueSub: 'AEC Salem'
});

const FONT_STACK = "Manrope, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapText(text, maxCharsPerLine, maxLines) {
  const clean = String(text || '').trim().replace(/\s+/g, ' ');
  if (!clean) return ['—'];
  const words = clean.split(' ');
  const lines = [];
  let current = '';

  const pushChunk = (word) => {
    let remaining = word;
    while (remaining.length > maxCharsPerLine && lines.length < maxLines - 1) {
      lines.push(remaining.slice(0, maxCharsPerLine - 1) + '-');
      remaining = remaining.slice(maxCharsPerLine - 1);
    }
    current = remaining;
  };

  for (const word of words) {
    if (!current) {
      if (word.length > maxCharsPerLine) {
        pushChunk(word);
      } else {
        current = word;
      }
      continue;
    }
    if ((current + ' ' + word).length <= maxCharsPerLine) {
      current = current + ' ' + word;
    } else {
      lines.push(current);
      if (lines.length >= maxLines) {
        current = '';
        break;
      }
      if (word.length > maxCharsPerLine) {
        pushChunk(word);
      } else {
        current = word;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // Append leftover words with ellipsis if truncated at maxLines
  const consumedLen = lines.join(' ').replace(/- /g, '').length;
  if (lines.length === maxLines && clean.length > consumedLen + 2) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length >= maxCharsPerLine
      ? last.slice(0, maxCharsPerLine - 1).trimEnd() + '…'
      : last + '…';
  }

  return lines;
}

function renderHeaderBadge(logoDataUri) {
  const uri = typeof logoDataUri === 'string' ? logoDataUri.trim() : '';
  if (uri) {
    return `
      <g>
        <rect x="44" y="43" width="44" height="44" rx="11" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.5"/>
        <image href="${escapeXml(uri)}" x="47" y="46" width="38" height="38" preserveAspectRatio="xMidYMid meet" clip-path="url(#logo-clip)"/>
      </g>
    `.trim();
  }

  // Fallback chip icon when logo cannot be loaded
  return `
    <g>
      <rect x="52.5" y="39" width="2.8" height="6" rx="1" fill="#F59E0B"/>
      <rect x="59.5" y="39" width="2.8" height="6" rx="1" fill="#F59E0B"/>
      <rect x="66.5" y="39" width="2.8" height="6" rx="1" fill="#F59E0B"/>
      <rect x="73.5" y="39" width="2.8" height="6" rx="1" fill="#F59E0B"/>
      <rect x="52.5" y="81" width="2.8" height="6" rx="1" fill="#F59E0B"/>
      <rect x="59.5" y="81" width="2.8" height="6" rx="1" fill="#F59E0B"/>
      <rect x="66.5" y="81" width="2.8" height="6" rx="1" fill="#F59E0B"/>
      <rect x="73.5" y="81" width="2.8" height="6" rx="1" fill="#F59E0B"/>
      <rect x="44" y="45" width="40" height="36" rx="9" fill="#FFFFFF" stroke="#0B1437" stroke-width="2.2"/>
      <rect x="55" y="54" width="18" height="18" rx="4" fill="none" stroke="#06B6D4" stroke-width="2.2"/>
    </g>
  `.trim();
}

function estimateChipWidth(label) {
  return Math.max(76, Math.round(label.length * 7.1 + 28));
}

function renderEventChips(eventNames) {
  const list = Array.isArray(eventNames)
    ? eventNames.map((e) => String(e || '').trim()).filter(Boolean)
    : [];

  if (!list.length) {
    return `
      <rect x="44" y="824" width="126" height="27" rx="13.5" fill="#DCF7FC"/>
      <text x="107" y="841.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" font-weight="700" fill="#0B1437">General Pass</text>
    `.trim();
  }

  const chipStyles = [
    { bg: '#DCF7FC', fg: '#0B1437' },
    { bg: '#FCE7F3', fg: '#0B1437' }
  ];

  const maxChipsRightX = 468; // Keep safe clearance from QR box at x=480
  let cursorX = 44;
  const parts = [];
  const extraCount = list.length > 2 ? list.length - 2 : 0;
  const extraLabel = extraCount > 0 ? `+${extraCount}` : '';
  const extraWidth = extraCount > 0 ? Math.max(42, extraLabel.length * 7.5 + 24) : 0;
  const limitForTwo = extraCount > 0 ? maxChipsRightX - extraWidth - 8 : maxChipsRightX;

  const shown = list.slice(0, 2);
  for (let i = 0; i < shown.length; i++) {
    let label = shown[i];
    let w = estimateChipWidth(label);
    const remainingBudget = (i === 0 && shown.length > 1)
      ? limitForTwo - cursorX - 96
      : limitForTwo - cursorX;

    if (w > remainingBudget && remainingBudget >= 72) {
      const maxChars = Math.max(6, Math.floor((remainingBudget - 28) / 7.1));
      label = label.slice(0, maxChars - 1).trimEnd() + '…';
      w = estimateChipWidth(label);
    }

    if (cursorX + w > limitForTwo && i > 0) {
      break;
    }

    const style = chipStyles[i % chipStyles.length];
    parts.push(`<rect x="${cursorX}" y="824" width="${w}" height="27" rx="13.5" fill="${style.bg}"/>`);
    parts.push(`<text x="${(cursorX + w / 2).toFixed(1)}" y="841.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" font-weight="700" fill="${style.fg}">${escapeXml(label)}</text>`);
    cursorX += w + 8;
  }

  if (extraCount > 0) {
    parts.push(`<rect x="${cursorX}" y="824" width="${extraWidth}" height="27" rx="13.5" fill="#0B1437"/>`);
    parts.push(`<text x="${(cursorX + extraWidth / 2).toFixed(1)}" y="841.5" text-anchor="middle" font-family="${FONT_STACK}" font-size="11.5" font-weight="700" fill="#FFFFFF">${escapeXml(extraLabel)}</text>`);
  }

  return parts.join('\n');
}

/**
 * Renders a 600x900 light-themed FELECIAN-2K27 Participant ID card SVG string.
 */
function cardLight({
  name,
  college,
  regId,
  eventNames = [],
  gender,
  seed,
  logoDataUri,
  shirt,
  qrValue,
  config = CARD_EVENT_INFO
} = {}) {
  if (typeof seed !== 'string' || !seed.trim()) {
    throw new Error('cardLight requires a non-empty seed string.');
  }

  const resolvedGender = resolveGender(gender, seed);
  const avatarMarkup = avatar({ gender: resolvedGender, seed, shirt });

  const cleanEvents = Array.isArray(eventNames)
    ? eventNames.map((e) => String(e || '').trim()).filter(Boolean)
    : [];

  const subtitle = cleanEvents.length === 1
    ? cleanEvents[0]
    : (cleanEvents.length > 1 ? `${cleanEvents.length} events participant` : 'Symposium Participant');

  const cleanName = String(name || 'Participant').trim().replace(/\s+/g, ' ');
  const nameLines = cleanName.length > 16
    ? wrapText(cleanName, cleanName.length > 26 ? 21 : 17, 2)
    : [cleanName];
  const nameFontSize = nameLines.length === 1
    ? (cleanName.length > 14 ? 34 : 38)
    : (cleanName.length > 25 ? 29 : 34);
  const nameMarkup = nameLines.length === 1
    ? `<text x="300" y="551" text-anchor="middle" font-family="${FONT_STACK}" font-size="${nameFontSize}" font-weight="800" fill="#0B1437">${escapeXml(nameLines[0])}</text>
       <text x="300" y="584" text-anchor="middle" font-family="${FONT_STACK}" font-size="16.5" font-weight="700" fill="#4F46E5">${escapeXml(subtitle)}</text>`
    : `<text x="300" y="534" text-anchor="middle" font-family="${FONT_STACK}" font-size="${nameFontSize}" font-weight="800" fill="#0B1437">${escapeXml(nameLines[0])}</text>
       <text x="300" y="568" text-anchor="middle" font-family="${FONT_STACK}" font-size="${nameFontSize}" font-weight="800" fill="#0B1437">${escapeXml(nameLines[1])}</text>
       <text x="300" y="599" text-anchor="middle" font-family="${FONT_STACK}" font-size="16.5" font-weight="700" fill="#4F46E5">${escapeXml(subtitle)}</text>`;

  const cleanCollege = String(college || '—').trim().replace(/\s+/g, ' ');
  const collegeLines = wrapText(cleanCollege, cleanCollege.length > 52 ? 32 : 28, 3);
  const collegeFontSize = collegeLines.length >= 3 ? 12.2 : 13.5;
  const collegeLineHeight = collegeLines.length >= 3 ? 15.5 : 17;
  const collegeMarkup = collegeLines.map((line, i) => (
    `<text x="316" y="${(688 + i * collegeLineHeight).toFixed(1)}" font-family="${FONT_STACK}" font-size="${collegeFontSize}" font-weight="700" fill="#0B1437">${escapeXml(line)}</text>`
  )).join('\n');

  const safeRegId = String(regId || 'FEL27-0000').trim();
  const safeQrValue = String(qrValue || safeRegId).trim();
  const qrMarkup = qrSvg(safeQrValue, { x: 487, y: 795, size: 62, dark: '#1E0F0D' });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900">
  <defs>
    <clipPath id="card-clip">
      <rect x="0" y="0" width="600" height="900" rx="28"/>
    </clipPath>
    <clipPath id="logo-clip">
      <rect x="47" y="46" width="38" height="38" rx="8"/>
    </clipPath>
    <clipPath id="portal-clip">
      <path d="M 150 495 L 150 295 A 150 150 0 0 1 450 295 L 450 495 Z"/>
    </clipPath>
    <clipPath id="avatar-clip">
      <rect x="130" y="130" width="340" height="365"/>
    </clipPath>
    <radialGradient id="glow-tr" cx="88%" cy="10%" r="55%">
      <stop offset="0%" stop-color="#BAE6FD" stop-opacity="0.62"/>
      <stop offset="100%" stop-color="#F6F8FC" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow-bl" cx="8%" cy="54%" r="48%">
      <stop offset="0%" stop-color="#FBCFE8" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="#F6F8FC" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="subtitle-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0284C7"/>
      <stop offset="50%" stop-color="#6366F1"/>
      <stop offset="100%" stop-color="#DB2777"/>
    </linearGradient>
    <linearGradient id="portal-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#BEE3FF"/>
      <stop offset="50%" stop-color="#D9D6FE"/>
      <stop offset="100%" stop-color="#FAD5E8"/>
    </linearGradient>
  </defs>

  <g clip-path="url(#card-clip)">
    <rect x="0" y="0" width="600" height="900" fill="#F6F8FC"/>
    <rect x="0" y="0" width="600" height="900" fill="url(#glow-tr)"/>
    <rect x="0" y="0" width="600" height="900" fill="url(#glow-bl)"/>

    <!-- Subtle circuit traces -->
    <g fill="none" stroke="#CBD5E1" stroke-width="1.4" opacity="0.65">
      <path d="M 0 198 H 60 V 260 H 108"/>
      <path d="M 600 330 H 540 V 390 H 500"/>
      <path d="M 0 582 H 30 V 628"/>
      <path d="M 600 562 H 570 V 602"/>
    </g>

    <!-- Floating technical geometric accents -->
    <g stroke-linecap="round">
      <path d="M 96 197 V 211 M 89 204 H 103" stroke="#0EA5E9" stroke-width="2.2" fill="none"/>
      <circle cx="82" cy="246" r="3.8" fill="#F472B6"/>
      <path d="M 80 337 V 351 M 73 344 H 87" stroke="#F59E0B" stroke-width="2.2" fill="none"/>
      <circle cx="508" cy="184" r="3.5" fill="#0EA5E9"/>
      <path d="M 521 237 V 251 M 514 244 H 528" stroke="#EC4899" stroke-width="2.2" fill="none"/>
      <circle cx="515" cy="414" r="5" fill="none" stroke="#4F46E5" stroke-width="2"/>
    </g>

    <!-- Header -->
    ${renderHeaderBadge(logoDataUri)}
    <text x="100" y="68" font-family="${FONT_STACK}" font-size="21" font-weight="800" letter-spacing="1.4" fill="#0B1437">FELECIAN-2K27</text>
    <text x="101" y="87" font-family="${FONT_STACK}" font-size="9.5" font-weight="700" letter-spacing="2.3" fill="url(#subtitle-grad)">NATIONAL TECHNICAL SYMPOSIUM</text>

    <rect x="436" y="48" width="120" height="34" rx="17" fill="#0B1437"/>
    <text x="496" y="69" text-anchor="middle" font-family="${FONT_STACK}" font-size="10.5" font-weight="700" letter-spacing="2" fill="#FFFFFF">PARTICIPANT</text>

    <!-- Concentric Triple Arch Portal -->
    <path d="M 105 495 L 105 295 A 195 195 0 0 1 495 295 L 495 495" fill="none" stroke="#EAB308" stroke-width="1.5"/>
    <path d="M 120 495 L 120 295 A 180 180 0 0 1 480 295 L 480 495" fill="none" stroke="#F472B6" stroke-width="1.5"/>
    <path d="M 135 495 L 135 295 A 165 165 0 0 1 465 295 L 465 495" fill="none" stroke="#38BDF8" stroke-width="1.5"/>

    <g clip-path="url(#portal-clip)">
      <rect x="150" y="145" width="300" height="350" fill="url(#portal-grad)"/>
      <circle cx="300" cy="340" r="118" fill="#FFFFFF" fill-opacity="0.28"/>
    </g>

    <!-- Seeded Avatar -->
    <g clip-path="url(#avatar-clip)">
      ${avatarMarkup}
    </g>

    <!-- Portal Baseline -->
    <line x1="97" y1="495" x2="503" y2="495" stroke="#0B1437" stroke-width="2.4" stroke-linecap="round"/>

    <!-- Name & Event Summary -->
    ${nameMarkup}

    <!-- Perforated Divider & Notches -->
    <circle cx="0" cy="628" r="14" fill="#E2E8F0"/>
    <circle cx="600" cy="628" r="14" fill="#E2E8F0"/>
    <line x1="28" y1="628" x2="572" y2="628" stroke="#CBD5E1" stroke-width="2" stroke-dasharray="4 8" stroke-linecap="round"/>

    <!-- Metadata Columns -->
    <text x="44" y="668" font-family="${FONT_STACK}" font-size="9.5" font-weight="700" letter-spacing="2" fill="#64748B">REGISTRATION ID</text>
    <text x="44" y="698" font-family="${FONT_STACK}" font-size="25" font-weight="800" fill="#0B1437">${escapeXml(safeRegId)}</text>

    <text x="316" y="668" font-family="${FONT_STACK}" font-size="9.5" font-weight="700" letter-spacing="2" fill="#64748B">COLLEGE</text>
    ${collegeMarkup}

    <text x="44" y="742" font-family="${FONT_STACK}" font-size="9.5" font-weight="700" letter-spacing="2" fill="#64748B">DATE &amp; TIME</text>
    <text x="44" y="764" font-family="${FONT_STACK}" font-size="13.5" font-weight="700" fill="#0B1437">${escapeXml(config.date)}</text>
    <text x="44" y="783" font-family="${FONT_STACK}" font-size="13" font-weight="600" fill="#64748B">${escapeXml(config.time)}</text>

    <text x="316" y="742" font-family="${FONT_STACK}" font-size="9.5" font-weight="700" letter-spacing="2" fill="#64748B">VENUE</text>
    <text x="316" y="764" font-family="${FONT_STACK}" font-size="13.5" font-weight="700" fill="#0B1437">${escapeXml(config.venue)}</text>
    <text x="316" y="783" font-family="${FONT_STACK}" font-size="13" font-weight="600" fill="#64748B">${escapeXml(config.venueSub)}</text>

    <!-- Events Chips -->
    <text x="44" y="813" font-family="${FONT_STACK}" font-size="9.5" font-weight="700" letter-spacing="2" fill="#64748B">EVENTS</text>
    ${renderEventChips(cleanEvents)}

    <!-- QR Box -->
    <rect x="480" y="788" width="76" height="76" rx="12" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.4"/>
    ${qrMarkup}
  </g>
</svg>`;
}

module.exports = {
  CARD_EVENT_INFO,
  cardLight
};
