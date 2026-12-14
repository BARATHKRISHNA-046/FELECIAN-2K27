const path = require('path');
const QRCode = require('qrcode');
const { Resvg } = require('@resvg/resvg-js');

const FONT_FILES = [
  path.join(__dirname, '..', 'fonts', 'Fraunces-Bold.ttf'),
  path.join(__dirname, '..', 'fonts', 'Manrope-Regular.ttf'),
  path.join(__dirname, '..', 'fonts', 'Manrope-Bold.ttf')
];

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapText(text, maxChars, maxLines) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word.length > maxChars ? word.slice(0, maxChars - 1) + '…' : word;
      if (lines.length === maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length + 2) {
    const last = lines[maxLines - 1];
    if (!last.endsWith('…')) {
      lines[maxLines - 1] = last.slice(0, Math.max(1, maxChars - 1)) + '…';
    }
  }
  return lines;
}

function computeAvatarSeed({ registrationId, personIndex, email, name } = {}) {
  const reg = String(registrationId || '').trim();
  if (reg) {
    const idx = Number(personIndex);
    if (!Number.isInteger(idx) || idx < 1) {
      throw new Error(`Invalid personIndex "${personIndex}" for registrationId "${reg}".`);
    }
    return `${reg}-${idx}`;
  }
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(name || '').trim();
  const combined = [cleanEmail, cleanName].filter(Boolean).join('|');
  if (!combined) {
    throw new Error('Avatar seed is empty: provide registrationId + personIndex or email + name.');
  }
  return combined;
}

function hashSeed(seedStr) {
  if (typeof seedStr !== 'string' || !seedStr.trim()) {
    throw new Error('Avatar seed must be a non-empty string.');
  }
  let h = 2166136261 >>> 0;
  const str = seedStr.trim();
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // Final avalanche mixing so sequential suffixes (-1, -2) diverge strongly
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function createSeededRng(seedStr) {
  let state = hashSeed(seedStr);
  const next = () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Warm up two rounds
  next();
  next();
  return next;
}

function pickFrom(arr, rand) {
  return arr[Math.floor(rand() * arr.length)];
}

const SKIN_TONES = [
  { name: 'fair-warm', skin: '#F5D5B8', shade: '#DFB693' },
  { name: 'light-wheatish', skin: '#E9C5A4', shade: '#D3A682' },
  { name: 'medium-golden', skin: '#D4A176', shade: '#B88358' },
  { name: 'olive-tan', skin: '#BD8662', shade: '#A06B47' },
  { name: 'deep-brown', skin: '#8D5B41', shade: '#72442D' }
];

const HAIR_COLORS = [
  { name: 'jet-black', hex: '#181514' },
  { name: 'espresso-black', hex: '#261D19' },
  { name: 'dark-chocolate', hex: '#3A2820' },
  { name: 'chestnut-brown', hex: '#533526' },
  { name: 'walnut-brown', hex: '#6B422B' }
];

const TOP_COLORS = [
  { name: 'deep-navy', fill: '#162038', accent: '#6B7C93', collarDot: '#0F172A' },
  { name: 'forest-teal', fill: '#154B4A', accent: '#5AA4A1', collarDot: '#0D3332' },
  { name: 'cream', fill: '#F4F2EC', accent: '#C7C1B4', collarDot: '#475569' },
  { name: 'slate-blue', fill: '#26406E', accent: '#849DC7', collarDot: '#172847' },
  { name: 'charcoal-plum', fill: '#362238', accent: '#8D6B94', collarDot: '#211322' },
  { name: 'olive-sage', fill: '#354A32', accent: '#7E9979', collarDot: '#1F2E1D' }
];

const MALE_HAIRSTYLES = ['crop', 'quiff', 'side-part', 'curly-crown'];
const FEMALE_HAIRSTYLES = ['long-straight', 'bob', 'ponytail', 'bun', 'wavy-long'];

function resolveAvatarTraits(gender, seed) {
  if (typeof seed !== 'string' || !seed.trim()) {
    throw new Error('resolveAvatarTraits requires a non-empty seed string.');
  }
  const rand = createSeededRng(seed);
  const skinTone = pickFrom(SKIN_TONES, rand);
  const hairColor = pickFrom(HAIR_COLORS, rand);
  const topColor = pickFrom(TOP_COLORS, rand);

  const g = String(gender || '').trim().toLowerCase();
  let styleSet = 'male';
  if (g === 'female') {
    styleSet = 'female';
  } else if (g === 'male') {
    styleSet = 'male';
  } else {
    styleSet = rand() < 0.5 ? 'male' : 'female';
  }

  if (styleSet === 'female') {
    const hairstyle = pickFrom(FEMALE_HAIRSTYLES, rand);
    return {
      styleSet,
      skinTone,
      hairColor,
      topColor,
      hairstyle,
      hasBeard: false,
      hasEarrings: true
    };
  }

  const hairstyle = pickFrom(MALE_HAIRSTYLES, rand);
  const hasBeard = rand() < 0.45;
  return {
    styleSet,
    skinTone,
    hairColor,
    topColor,
    hairstyle,
    hasBeard,
    hasEarrings: false
  };
}

function buildMaleHairSvg(hairstyle, hairHex) {
  switch (hairstyle) {
    case 'quiff':
      return `
        <!-- Tall Quiff / Pompadour -->
        <path d="M376 508 C368 446, 392 406, 444 402 C486 399, 508 438, 494 508 C484 468, 464 452, 434 454 C404 456, 386 472, 376 508 Z" fill="${hairHex}"/>
        <path d="M406 426 C428 408, 468 412, 482 436" fill="none" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="4" stroke-linecap="round"/>
      `;
    case 'side-part':
      return `
        <!-- Side-Parted Swoop -->
        <path d="M375 508 C370 412, 442 404, 488 432 C500 450, 498 486, 494 508 C486 474, 468 460, 446 460 C424 460, 404 446, 398 438 C392 464, 384 484, 375 508 Z" fill="${hairHex}"/>
        <path d="M400 442 C432 432, 468 442, 486 462" fill="none" stroke="${hairHex}" stroke-width="10" stroke-linecap="round"/>
      `;
    case 'curly-crown':
      return `
        <!-- Curly Crown -->
        <g fill="${hairHex}">
          <circle cx="388" cy="466" r="22"/>
          <circle cx="412" cy="440" r="25"/>
          <circle cx="442" cy="434" r="26"/>
          <circle cx="470" cy="446" r="24"/>
          <circle cx="486" cy="472" r="20"/>
          <circle cx="382" cy="492" r="14"/>
          <circle cx="488" cy="494" r="14"/>
        </g>
      `;
    case 'crop':
    default:
      return `
        <!-- Short Crew Crop -->
        <path d="M377 502 C374 414, 496 414, 493 502 C484 474, 464 464, 435 464 C406 464, 386 474, 377 502 Z" fill="${hairHex}"/>
      `;
  }
}

function buildFemaleHairBackSvg(hairstyle, hairHex) {
  switch (hairstyle) {
    case 'bob':
      return `
        <!-- Chin-Length Bob Back -->
        <path d="M356 478 C354 398, 516 398, 514 478 L520 598 C518 618, 496 626, 482 618 L388 618 C374 626, 352 618, 350 598 Z" fill="${hairHex}"/>
      `;
    case 'ponytail':
      return `
        <!-- High Ponytail Trailing Back -->
        <circle cx="488" cy="438" r="22" fill="${hairHex}"/>
        <path d="M492 434 C534 446, 548 532, 526 624 C514 636, 494 622, 498 590 C504 540, 496 488, 476 458 Z" fill="${hairHex}"/>
        <ellipse cx="482" cy="442" rx="10" ry="7" transform="rotate(-25 482 442)" fill="#D97706"/>
      `;
    case 'bun':
      return `
        <!-- Top / Crown Bun -->
        <circle cx="435" cy="416" r="32" fill="${hairHex}"/>
        <ellipse cx="435" cy="436" rx="22" ry="6" fill="#D97706"/>
      `;
    case 'wavy-long':
      return `
        <!-- Wavy Long Layered Locks -->
        <path d="M350 470 C346 380, 524 380, 520 470 Q536 520 520 568 Q536 616 516 654 C502 664, 482 652, 478 638 L392 638 C388 652, 368 664, 354 654 Q334 616 350 568 Q334 520 350 470 Z" fill="${hairHex}"/>
      `;
    case 'long-straight':
    default:
      return `
        <!-- Long Straight Hair Back -->
        <path d="M352 465 C352 382, 518 382, 518 465 L524 636 C524 654, 502 660, 488 650 L382 650 C368 660, 346 654, 346 636 Z" fill="${hairHex}"/>
      `;
  }
}

function buildFemaleHairFrontSvg(hairstyle, hairHex) {
  switch (hairstyle) {
    case 'ponytail':
    case 'bun':
      return `
        <!-- Pulled-Back Smooth Crown -->
        <path d="M376 508 C373 414, 497 414, 494 508 C484 470, 462 456, 435 456 C408 456, 386 470, 376 508 Z" fill="${hairHex}"/>
      `;
    case 'bob':
      return `
        <!-- Bob Side-Swept Fringe -->
        <path d="M372 516 C370 412, 500 412, 498 516 C488 474, 468 460, 444 462 C416 464, 392 480, 372 516 Z" fill="${hairHex}"/>
      `;
    case 'wavy-long':
      return `
        <!-- Wavy Curtain Framing -->
        <path d="M372 520 C368 412, 502 412, 498 520 C486 474, 464 456, 435 462 C406 456, 384 474, 372 520 Z" fill="${hairHex}"/>
        <path d="M372 520 Q358 564 374 606" fill="none" stroke="${hairHex}" stroke-width="12" stroke-linecap="round"/>
        <path d="M498 520 Q512 564 496 606" fill="none" stroke="${hairHex}" stroke-width="12" stroke-linecap="round"/>
      `;
    case 'long-straight':
    default:
      return `
        <!-- Parted Straight Front -->
        <path d="M374 512 C374 412, 496 412, 496 512 C486 472, 462 458, 435 462 C408 458, 384 472, 374 512 Z" fill="${hairHex}"/>
      `;
  }
}

function buildAvatarSvg(gender, seed) {
  if (typeof seed !== 'string' || !seed.trim()) {
    throw new Error('buildAvatarSvg requires a non-empty seed string.');
  }
  const traits = resolveAvatarTraits(gender, seed.trim());
  const { skinTone, hairColor, topColor, styleSet, hairstyle, hasBeard, hasEarrings } = traits;

  if (styleSet === 'female') {
    return `
      ${buildFemaleHairBackSvg(hairstyle, hairColor.hex)}
      <!-- Shoulders / Top -->
      <path d="M300 842 C304 695, 360 650, 435 650 C510 650, 566 695, 570 842 Z" fill="${topColor.fill}"/>
      <!-- Subtle Collar Trim -->
      <path d="M396 656 Q435 688 474 656" fill="none" stroke="${topColor.accent}" stroke-width="5" stroke-linecap="round"/>
      <!-- Neck -->
      <rect x="415" y="592" width="40" height="72" rx="16" fill="${skinTone.shade}"/>
      <!-- Ears & Gold Earrings -->
      <ellipse cx="378" cy="542" rx="10" ry="15" fill="${skinTone.shade}"/>
      <ellipse cx="492" cy="542" rx="10" ry="15" fill="${skinTone.shade}"/>
      ${hasEarrings ? `
        <circle cx="377" cy="558" r="5" fill="#EAB308"/>
        <circle cx="493" cy="558" r="5" fill="#EAB308"/>
        <circle cx="377" cy="566" r="3.2" fill="#FDE047"/>
        <circle cx="493" cy="566" r="3.2" fill="#FDE047"/>
      ` : ''}
      <!-- Faceless Smooth Head -->
      <path d="M382 485 C382 430, 488 430, 488 485 L488 548 C488 592, 462 616, 435 616 C408 616, 382 592, 382 548 Z" fill="${skinTone.skin}"/>
      ${buildFemaleHairFrontSvg(hairstyle, hairColor.hex)}
    `;
  }

  return `
    <!-- Shoulders / Shirt -->
    <path d="M298 842 C302 695, 358 652, 435 652 C512 652, 568 695, 572 842 Z" fill="${topColor.fill}"/>
    <!-- Neck -->
    <rect x="414" y="592" width="42" height="74" rx="16" fill="${skinTone.shade}"/>
    <!-- Collar Accent -->
    <polygon points="414,650 435,668 410,676" fill="${topColor.accent}"/>
    <polygon points="456,650 435,668 460,676" fill="${topColor.accent}"/>
    <circle cx="435" cy="668" r="6" fill="${topColor.collarDot}"/>
    <!-- Ears -->
    <ellipse cx="378" cy="540" rx="10" ry="16" fill="${skinTone.shade}"/>
    <ellipse cx="492" cy="540" rx="10" ry="16" fill="${skinTone.shade}"/>
    <!-- Faceless Smooth Head -->
    <path d="M382 484 C382 432, 488 432, 488 484 L488 548 C488 594, 462 618, 435 618 C408 618, 382 594, 382 548 Z" fill="${skinTone.skin}"/>
    ${hasBeard ? `<path d="M382 536 C382 596, 412 622, 435 622 C458 622, 488 596, 488 536 L478 540 C474 576, 456 594, 435 594 C414 594, 396 576, 392 540 Z" fill="${hairColor.hex}"/>` : ''}
    ${buildMaleHairSvg(hairstyle, hairColor.hex)}
  `;
}

function buildIdCardSvg({
  registrationId,
  personName,
  email,
  gender,
  college,
  selectedEvents,
  qrDataUri,
  personNumber,
  avatarSeed
}) {
  const resolvedSeed = (typeof avatarSeed === 'string' && avatarSeed.trim())
    ? avatarSeed.trim()
    : computeAvatarSeed({ registrationId, personIndex: personNumber, email, name: personName });
  const nameLines = wrapText(personName || 'Participant', 16, 2);
  const nameFontSize = nameLines.length > 1 || (nameLines[0] || '').length > 13 ? 34 : 38;
  const nameSvg = nameLines
    .map((line, i) => `<text x="38" y="${138 + i * 40}" font-family="Manrope" font-size="${nameFontSize}" font-weight="700" fill="#7F2220">${escapeXml(line)}</text>`)
    .join('');

  const evtList = Array.isArray(selectedEvents) ? selectedEvents : [];
  const subtitleText = evtList.length === 1
    ? evtList[0]
    : `${evtList.length} events participant`;
  const subtitleY = 148 + (nameLines.length - 1) * 40 + 26;

  const arrowTopY = subtitleY + 14;
  const arrowSvg = `
    <path d="M120 ${arrowTopY + 34} Q70 ${arrowTopY + 32} 68 ${arrowTopY}" fill="none" stroke="#7F2220" stroke-width="1.6" stroke-linecap="round"/>
    <path d="M63 ${arrowTopY + 8} L68 ${arrowTopY} L74 ${arrowTopY + 7}" fill="none" stroke="#7F2220" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
  `;

  const collegeLines = wrapText(college || 'Annapoorana Engineering College', 26, 3);
  const collegeSvg = collegeLines
    .map((line, i) => `<text x="38" y="${508 + i * 19}" font-family="Manrope" font-size="14" font-weight="700" fill="#1E1E1E">${escapeXml(line)}</text>`)
    .join('');

  const shownEvents = evtList.slice(0, 4);
  const extraCount = evtList.length - shownEvents.length;
  const eventsStartY = 508 + collegeLines.length * 19 + 34;
  const eventsSvg = shownEvents
    .map((evt, i) => `<text x="38" y="${eventsStartY + i * 20}" font-family="Manrope" font-size="13.5" font-weight="700" fill="#1E1E1E">• ${escapeXml(evt)}</text>`)
    .join('');
  const extraSvg = extraCount > 0
    ? `<text x="48" y="${eventsStartY + shownEvents.length * 20}" font-family="Manrope" font-size="12.5" font-weight="700" fill="#7F2220">+${extraCount} more</text>`
    : '';

  const concentricRings = [180, 215, 250, 285, 320, 355, 390, 425]
    .map((r) => `<circle cx="435" cy="625" r="${r}" fill="none" stroke="#B67E78" stroke-width="1.2" stroke-opacity="0.48"/>`)
    .join('');

  return `
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="840" viewBox="0 0 600 840">
  <defs>
    <clipPath id="cardClip">
      <rect x="0" y="0" width="600" height="840" rx="28" ry="28"/>
    </clipPath>
  </defs>
  <g clip-path="url(#cardClip)">
    <rect x="0" y="0" width="600" height="840" fill="#EBEAE5"/>
    ${concentricRings}
    <circle cx="435" cy="625" r="158" fill="#7F2220"/>

    <!-- Top Brand & Pill -->
    <text x="38" y="64" font-family="Fraunces" font-size="34" font-weight="700" fill="#7F2220" letter-spacing="2">FELECIAN</text>
    <text x="38" y="84" font-family="Manrope" font-size="12" font-weight="700" fill="#7F2220" letter-spacing="1.6">2K27 · ECE SYMPOSIUM</text>

    <rect x="442" y="38" width="122" height="32" rx="16" fill="none" stroke="#7F2220" stroke-width="1.6"/>
    <text x="503" y="58.5" text-anchor="middle" font-family="Manrope" font-size="11.5" font-weight="700" fill="#7F2220" letter-spacing="1.2">PARTICIPANT</text>

    <!-- Participant Name & Event Count -->
    ${nameSvg}
    <text x="38" y="${subtitleY}" font-family="Manrope" font-size="18" font-weight="700" fill="#7F2220">${escapeXml(subtitleText)}</text>
    ${arrowSvg}

    <!-- Avatar -->
    ${buildAvatarSvg(gender, resolvedSeed)}

    <!-- Registration Details (Left Column) -->
    <text x="38" y="405" font-family="Manrope" font-size="11" font-weight="700" fill="#6E625E" letter-spacing="1">REGISTRATION ID</text>
    <text x="38" y="434" font-family="Manrope" font-size="24" font-weight="700" fill="#1E1E1E">${escapeXml(registrationId)}</text>

    <text x="38" y="486" font-family="Manrope" font-size="11" font-weight="700" fill="#6E625E" letter-spacing="1">COLLEGE</text>
    ${collegeSvg}

    <text x="38" y="${eventsStartY - 20}" font-family="Manrope" font-size="11" font-weight="700" fill="#6E625E" letter-spacing="1">PARTICIPATING IN</text>
    ${eventsSvg}
    ${extraSvg}

    <!-- QR Code Bottom Left -->
    <rect x="34" y="696" width="112" height="112" rx="8" fill="#FFFFFF"/>
    ${qrDataUri ? `<image href="${qrDataUri}" x="38" y="700" width="104" height="104"/>` : ''}
  </g>
</svg>`.trim();
}

async function renderIdCardPngBuffer({
  registrationId,
  personName,
  email,
  gender,
  college,
  selectedEvents,
  qrValue,
  personNumber,
  avatarSeed
}) {
  const qrDataUri = await QRCode.toDataURL(String(qrValue || registrationId), {
    width: 240,
    margin: 1,
    color: { dark: '#1E1E1E', light: '#FFFFFF' }
  });

  const svg = buildIdCardSvg({
    registrationId,
    personName,
    email,
    gender,
    college,
    selectedEvents,
    qrDataUri,
    personNumber,
    avatarSeed
  });

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: 900 },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: 'Manrope'
    }
  });

  return resvg.render().asPng();
}

module.exports = {
  computeAvatarSeed,
  buildIdCardSvg,
  renderIdCardPngBuffer,
  buildAvatarSvg,
  resolveAvatarTraits
};
