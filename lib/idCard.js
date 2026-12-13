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

function buildAvatarSvg(gender, variantIndex = 0) {
  const g = String(gender || '').toLowerCase();
  const palettes = [
    { skin: '#E9C5A4', skinShade: '#D3A682', hair: '#2D211B', outfit: '#162038', accent: '#6B7C93' },
    { skin: '#BD8662', skinShade: '#A26D4B', hair: '#1F1815', outfit: '#154B4A', accent: '#5AA4A1' },
    { skin: '#F0CFAF', skinShade: '#D9AE88', hair: '#3B2B22', outfit: '#F4F2EC', accent: '#D8D4C9' },
    { skin: '#D49E76', skinShade: '#B9825C', hair: '#231B17', outfit: '#1C2541', accent: '#7B90B5' }
  ];
  const pal = palettes[Math.abs(variantIndex) % palettes.length];

  if (g === 'female') {
    const outfitColor = variantIndex % 2 === 0 ? '#F4F2EC' : '#162038';
    return `
      <!-- Long Hair Back -->
      <path d="M352 465 C352 382, 518 382, 518 465 L524 625 C524 645, 502 652, 488 642 L382 642 C368 652, 346 645, 346 625 Z" fill="${pal.hair}"/>
      <!-- Shoulders / Top -->
      <path d="M300 842 C304 695, 360 650, 435 650 C510 650, 566 695, 570 842 Z" fill="${outfitColor}"/>
      <!-- Neck -->
      <rect x="415" y="592" width="40" height="72" rx="16" fill="${pal.skinShade}"/>
      <!-- Ears & Gold Earrings -->
      <ellipse cx="378" cy="542" rx="10" ry="15" fill="${pal.skinShade}"/>
      <ellipse cx="492" cy="542" rx="10" ry="15" fill="${pal.skinShade}"/>
      <circle cx="377" cy="559" r="5" fill="#EAB308"/>
      <circle cx="493" cy="559" r="5" fill="#EAB308"/>
      <!-- Face -->
      <path d="M382 485 C382 430, 488 430, 488 485 L488 548 C488 592, 462 616, 435 616 C408 616, 382 592, 382 548 Z" fill="${pal.skin}"/>
      <!-- Parted Hair Front -->
      <path d="M376 512 C376 420, 494 420, 494 512 C486 474, 460 458, 435 462 C410 458, 384 474, 376 512 Z" fill="${pal.hair}"/>
    `;
  }

  if (g === 'male') {
    const hasBeard = variantIndex % 2 === 0;
    const shirtColor = variantIndex % 2 === 0 ? '#162038' : '#184E4E';
    return `
      <!-- Shoulders / Shirt -->
      <path d="M298 842 C302 695, 358 652, 435 652 C512 652, 568 695, 572 842 Z" fill="${shirtColor}"/>
      <!-- Neck -->
      <rect x="414" y="592" width="42" height="74" rx="16" fill="${pal.skinShade}"/>
      <!-- Collar / Bow Accent -->
      <polygon points="414,650 435,668 410,676" fill="${pal.accent}"/>
      <polygon points="456,650 435,668 460,676" fill="${pal.accent}"/>
      <circle cx="435" cy="668" r="6" fill="#0F172A"/>
      <!-- Ears -->
      <ellipse cx="378" cy="540" rx="10" ry="16" fill="${pal.skinShade}"/>
      <ellipse cx="492" cy="540" rx="10" ry="16" fill="${pal.skinShade}"/>
      <!-- Face -->
      <path d="M382 484 C382 432, 488 432, 488 484 L488 548 C488 594, 462 618, 435 618 C408 618, 382 594, 382 548 Z" fill="${pal.skin}"/>
      ${hasBeard ? `<path d="M382 536 C382 596, 412 622, 435 622 C458 622, 488 596, 488 536 L478 540 C474 576, 456 594, 435 594 C414 594, 396 576, 392 540 Z" fill="${pal.hair}"/>` : ''}
      <!-- Short Hair -->
      <path d="M377 510 C372 430, 498 430, 493 510 C486 476, 465 462, 435 462 C405 462, 384 476, 377 510 Z" fill="${pal.hair}"/>
    `;
  }

  // Neutral / Other avatar
  return `
    <path d="M300 842 C304 696, 360 652, 435 652 C510 652, 566 696, 570 842 Z" fill="#1E3A5F"/>
    <rect x="415" y="592" width="40" height="72" rx="16" fill="${pal.skinShade}"/>
    <ellipse cx="379" cy="540" rx="10" ry="15" fill="${pal.skinShade}"/>
    <ellipse cx="491" cy="540" rx="10" ry="15" fill="${pal.skinShade}"/>
    <path d="M382 486 C382 432, 488 432, 488 486 L488 548 C488 592, 462 616, 435 616 C408 616, 382 592, 382 548 Z" fill="${pal.skin}"/>
    <path d="M376 512 C372 426, 498 426, 494 512 C482 472, 462 460, 435 460 C408 460, 388 472, 376 512 Z" fill="${pal.hair}"/>
  `;
}

function buildIdCardSvg({
  registrationId,
  personName,
  gender,
  college,
  selectedEvents,
  qrDataUri,
  variantIndex = 0
}) {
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
    ${buildAvatarSvg(gender, variantIndex)}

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
  gender,
  college,
  selectedEvents,
  qrValue,
  variantIndex = 0
}) {
  const qrDataUri = await QRCode.toDataURL(String(qrValue || registrationId), {
    width: 240,
    margin: 1,
    color: { dark: '#1E1E1E', light: '#FFFFFF' }
  });

  const svg = buildIdCardSvg({
    registrationId,
    personName,
    gender,
    college,
    selectedEvents,
    qrDataUri,
    variantIndex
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
  buildIdCardSvg,
  renderIdCardPngBuffer
};
