const QRCode = require('qrcode');

const MALE_SHIRT_STYLES = ['polo', 'tee', 'formal', 'blazer', 'hoodie', 'kurta'];
const MALE_HAIRSTYLES = ['crop', 'quiff', 'side-part', 'curly-crown'];
const FEMALE_HAIRSTYLES = ['long-straight', 'bob', 'bun', 'ponytail', 'wavy-long'];

const SKIN_TONES = [
  { base: '#ECC49E', shadow: '#D3A47C' },
  { base: '#DFB184', shadow: '#C49263' },
  { base: '#C68E63', shadow: '#A76F45' },
  { base: '#975B38', shadow: '#794324' },
  { base: '#6E4228', shadow: '#522E1A' }
];

const HAIR_COLORS = [
  { base: '#181412', accent: '#2E2723' },
  { base: '#291F18', accent: '#423227' },
  { base: '#452B19', accent: '#5E3D26' },
  { base: '#5C381F', accent: '#75492B' },
  { base: '#6E4528', accent: '#885836' }
];

const FEMALE_TOP_COLORS = [
  '#B92B27',
  '#683068',
  '#141B2D',
  '#145E73',
  '#1E5641',
  '#254EDB'
];

const MALE_STYLE_PALETTES = {
  polo: [
    { body: '#141B2D', collar: '#27324D', accent: '#94A3B8' },
    { body: '#1E3A8A', collar: '#3B52A3', accent: '#93C5FD' },
    { body: '#145E73', collar: '#1E7A93', accent: '#BAE6FD' },
    { body: '#581C4C', collar: '#762B67', accent: '#FBCFE8' },
    { body: '#1E5641', collar: '#297257', accent: '#A7F3D0' },
    { body: '#7F1D1D', collar: '#9E2A2A', accent: '#FECACA' }
  ],
  tee: [
    { body: '#D4A017', neck: '#A1740C' },
    { body: '#0F766E', neck: '#0B554F' },
    { body: '#1D4ED8', neck: '#163BA4' },
    { body: '#B91C1C', neck: '#8E1515' },
    { body: '#4338CA', neck: '#32299C' },
    { body: '#15803D', neck: '#0E5C2B' }
  ],
  formal: [
    { body: '#F5EFE0', collar: '#FFFFFF', tie: '#7F1D1D' },
    { body: '#EFF6FF', collar: '#FFFFFF', tie: '#1E3A8A' },
    { body: '#F1F5F9', collar: '#FFFFFF', tie: '#0F766E' },
    { body: '#FEF2F2', collar: '#FFFFFF', tie: '#312E81' },
    { body: '#F0FDF4', collar: '#FFFFFF', tie: '#1E293B' },
    { body: '#EEF2FF', collar: '#FFFFFF', tie: '#6D28D9' }
  ],
  blazer: [
    { coat: '#161F36', lapel: '#0C1222', inner: '#FFFFFF' },
    { coat: '#1E293B', lapel: '#0F172A', inner: '#FFFFFF' },
    { coat: '#27272A', lapel: '#18181B', inner: '#F8FAFC' },
    { coat: '#1E3A5F', lapel: '#132640', inner: '#FFFFFF' },
    { coat: '#312E81', lapel: '#1E1B4B', inner: '#FFFFFF' },
    { coat: '#3B233E', lapel: '#251527', inner: '#F8FAFC' }
  ],
  hoodie: [
    { body: '#1C5440', rim: '#133C2D', cord: '#FFFFFF' },
    { body: '#1E3A8A', rim: '#152A63', cord: '#FFFFFF' },
    { body: '#4C1D95', rim: '#35126B', cord: '#FFFFFF' },
    { body: '#9A3412', rim: '#71240C', cord: '#FFFFFF' },
    { body: '#1F2937', rim: '#111827', cord: '#F8FAFC' },
    { body: '#0F766E', rim: '#0A544E', cord: '#FFFFFF' }
  ],
  kurta: [
    { body: '#CE9D32', trim: '#9B721D', btn: '#B45309' },
    { body: '#0F766E', trim: '#094E49', btn: '#115E59' },
    { body: '#7F1D1D', trim: '#581212', btn: '#991B1B' },
    { body: '#1E3A8A', trim: '#142861', btn: '#1D4ED8' },
    { body: '#7C2D12', trim: '#561E0B', btn: '#9A3412' },
    { body: '#4D7C0F', trim: '#345409', btn: '#3F6212' }
  ]
};

function assertSeed(seed) {
  if (typeof seed !== 'string' || !seed.trim()) {
    throw new Error('Avatar seed must be a non-empty string.');
  }
  return seed.trim();
}

/**
 * Deterministic seeded PRNG (FNV-1a + Murmur mix into Mulberry32).
 * Throws if seed is missing or empty so identical-avatar bugs fail loudly.
 */
function rng(seed) {
  const clean = assertSeed(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  let state = h >>> 0;
  return function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function computeAvatarSeed({ registrationId, personIndex, email, name } = {}) {
  const idx = Number.isInteger(personIndex) && personIndex > 0 ? personIndex : 1;
  const reg = typeof registrationId === 'string' ? registrationId.trim() : '';
  if (reg) {
    return `${reg}-${idx}`;
  }
  const em = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const nm = typeof name === 'string' ? name.trim().toLowerCase() : '';
  const fallback = [em, nm].filter(Boolean).join(':');
  if (!fallback) {
    throw new Error('Cannot compute avatar seed without registrationId or email/name.');
  }
  return idx > 1 ? `${fallback}-${idx}` : fallback;
}

/**
 * Resolves participant gender: preserves explicit 'male'/'female',
 * otherwise chooses deterministically from the seed.
 */
function resolveGender(gender, seed) {
  const cleanSeed = assertSeed(seed);
  const normalized = String(gender || '').trim().toLowerCase();
  if (normalized === 'male' || normalized === 'female') {
    return normalized;
  }
  return rng(`${cleanSeed}:g`)() < 0.5 ? 'male' : 'female';
}

function pickFrom(list, unitFloat) {
  return list[Math.floor(unitFloat * list.length) % list.length];
}

function renderMaleHair(style, hair) {
  // Head oval apex is ~y=223 (x=252..348). Hair crown rises to y=185..198 and meets forehead around y=232..244.
  switch (style) {
    case 'crop':
      return `
        <path d="M 250 256 C 248 178, 352 178, 350 256 L 346 256 C 343 238, 326 230, 300 230 C 274 230, 257 238, 254 256 Z" fill="${hair.base}"/>
      `;
    case 'quiff':
      return `
        <path d="M 249 258 C 245 182, 272 152, 308 154 C 340 156, 354 190, 350 258 L 346 258 C 342 238, 326 229, 300 229 C 274 229, 258 238, 254 258 Z" fill="${hair.base}"/>
        <path d="M 272 184 C 294 174, 318 177, 333 190" fill="none" stroke="${hair.accent}" stroke-width="2.2" stroke-linecap="round"/>
      `;
    case 'side-part':
      return `
        <path d="M 250 258 C 248 162, 352 162, 350 258 L 346 258 C 343 239, 327 229, 305 227 C 285 225, 270 232, 261 240 C 257 244, 255 250, 254 258 Z" fill="${hair.base}"/>
        <path d="M 284 184 C 281 200, 277 215, 271 228" fill="none" stroke="${hair.accent}" stroke-width="2" stroke-linecap="round"/>
      `;
    case 'curly-crown':
    default:
      return `
        <g fill="${hair.base}">
          <path d="M 250 256 C 248 184, 352 184, 350 256 L 346 256 C 342 238, 326 230, 300 230 C 274 230, 258 238, 254 256 Z"/>
          <circle cx="261" cy="206" r="14"/>
          <circle cx="279" cy="189" r="16"/>
          <circle cx="301" cy="185" r="17"/>
          <circle cx="323" cy="191" r="16"/>
          <circle cx="340" cy="208" r="14"/>
          <circle cx="254" cy="226" r="11"/>
          <circle cx="346" cy="226" r="11"/>
        </g>
      `;
  }
}

function renderBeard(hair) {
  return `<path d="M 254 268 C 254 295, 274 323, 300 323 C 326 323, 346 295, 346 268 L 343 268 C 338 286, 322 301, 300 301 C 278 301, 262 286, 257 268 Z" fill="${hair.base}"/>`;
}

function renderFemaleHairBack(style, hair) {
  switch (style) {
    case 'long-straight':
      return `<path d="M 242 256 C 242 174, 358 174, 358 256 L 363 402 C 345 398, 330 390, 320 382 L 280 382 C 270 390, 255 398, 237 402 Z" fill="${hair.base}"/>`;
    case 'bob':
      return `<path d="M 242 252 C 242 172, 358 172, 358 252 L 355 308 C 353 328, 336 338, 318 338 L 282 338 C 264 338, 247 328, 245 308 Z" fill="${hair.base}"/>`;
    case 'bun':
      return `
        <circle cx="300" cy="166" r="24" fill="${hair.base}"/>
        <rect x="282" y="182" width="36" height="5" rx="2.5" fill="#CA8A04"/>
        <path d="M 248 254 C 248 178, 352 178, 352 254 Z" fill="${hair.base}"/>
      `;
    case 'ponytail':
      return `
        <path d="M 326 196 C 362 198, 378 232, 375 288 C 373 330, 362 362, 350 384 C 341 360, 343 324, 345 282 C 345 248, 336 220, 320 208 Z" fill="${hair.base}"/>
        <circle cx="333" cy="204" r="5.5" fill="#CA8A04"/>
        <path d="M 248 254 C 248 176, 352 176, 352 254 Z" fill="${hair.base}"/>
      `;
    case 'wavy-long':
    default:
      return `<path d="M 240 256 C 238 170, 362 170, 360 256 C 372 288, 354 318, 370 352 C 378 372, 360 398, 352 414 L 320 396 L 280 396 L 248 414 C 240 398, 222 372, 230 352 C 246 318, 228 288, 240 256 Z" fill="${hair.base}"/>`;
  }
}

function renderFemaleHairFront(style, hair) {
  switch (style) {
    case 'bob':
      return `<path d="M 247 256 C 246 178, 354 178, 353 256 L 348 256 C 342 234, 318 228, 286 230 C 266 232, 257 242, 252 256 Z" fill="${hair.base}"/>`;
    case 'bun':
      return `<path d="M 248 256 C 249 180, 351 180, 352 256 L 347 256 C 341 234, 322 224, 300 224 C 278 224, 259 234, 253 256 Z" fill="${hair.base}"/>`;
    case 'ponytail':
      return `<path d="M 248 256 C 248 178, 352 178, 352 256 L 347 256 C 339 232, 318 224, 292 226 C 270 228, 258 239, 253 256 Z" fill="${hair.base}"/>`;
    case 'wavy-long':
      return `<path d="M 246 258 C 246 176, 354 176, 354 258 L 348 258 C 341 236, 326 227, 300 226 C 274 226, 259 237, 252 258 Z" fill="${hair.base}"/>`;
    case 'long-straight':
    default:
      return `<path d="M 246 258 C 246 176, 354 176, 354 258 L 348 258 C 340 235, 322 225, 294 225 C 271 225, 257 237, 252 258 Z" fill="${hair.base}"/>`;
  }
}

function renderMaleShirt(shirtStyle, pal, skin) {
  const torso = 'M 176 495 C 178 392, 232 344, 300 344 C 368 344, 422 392, 424 495 Z';
  switch (shirtStyle) {
    case 'polo':
      return `
        <path d="${torso}" fill="${pal.body}"/>
        <path d="M 276 344 L 300 370 L 324 344 Z" fill="${skin.base}"/>
        <polygon points="274,344 298,366 282,374 268,354" fill="${pal.collar}"/>
        <polygon points="326,344 302,366 318,374 332,354" fill="${pal.collar}"/>
        <line x1="300" y1="366" x2="300" y2="398" stroke="${pal.collar}" stroke-width="3"/>
        <circle cx="300" cy="376" r="2.2" fill="${pal.accent}"/>
        <circle cx="300" cy="390" r="2.2" fill="${pal.accent}"/>
      `;
    case 'tee':
      return `
        <path d="${torso}" fill="${pal.body}"/>
        <path d="M 276 344 C 284 366, 316 366, 324 344 Z" fill="${skin.base}"/>
        <path d="M 276 345 C 284 368, 316 368, 324 345" fill="none" stroke="${pal.neck}" stroke-width="5.5" stroke-linecap="round"/>
      `;
    case 'formal':
      return `
        <path d="${torso}" fill="${pal.body}"/>
        <path d="M 281 344 L 300 364 L 319 344 Z" fill="${skin.base}"/>
        <polygon points="276,344 300,364 282,380 272,354" fill="${pal.collar}" stroke="#CBD5E1" stroke-width="0.9"/>
        <polygon points="324,344 300,364 318,380 328,354" fill="${pal.collar}" stroke="#CBD5E1" stroke-width="0.9"/>
        <polygon points="295,358 305,358 304,369 296,369" fill="${pal.tie}"/>
        <polygon points="296,369 304,369 310,434 300,448 290,434" fill="${pal.tie}"/>
      `;
    case 'blazer':
      return `
        <path d="${torso}" fill="${pal.coat}"/>
        <polygon points="278,344 322,344 300,404" fill="${pal.inner}"/>
        <path d="M 282 344 C 288 358, 312 358, 318 344 Z" fill="${skin.base}"/>
        <polygon points="278,344 265,388 294,414 284,362" fill="${pal.lapel}"/>
        <polygon points="322,344 335,388 306,414 316,362" fill="${pal.lapel}"/>
      `;
    case 'hoodie':
      return `
        <path d="${torso}" fill="${pal.body}"/>
        <path d="M 273 344 C 282 365, 318 365, 327 344 Z" fill="${skin.base}"/>
        <path d="M 268 345 C 278 373, 322 373, 332 345" fill="none" stroke="${pal.rim}" stroke-width="4.5" stroke-linecap="round"/>
        <line x1="291" y1="366" x2="291" y2="414" stroke="${pal.cord}" stroke-width="2.6" stroke-linecap="round"/>
        <line x1="309" y1="366" x2="309" y2="414" stroke="${pal.cord}" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="291" cy="416" r="3.2" fill="${pal.cord}"/>
        <circle cx="309" cy="416" r="3.2" fill="${pal.cord}"/>
      `;
    case 'kurta':
    default:
      return `
        <path d="${torso}" fill="${pal.body}"/>
        <path d="M 277 344 C 285 362, 315 362, 323 344 Z" fill="${skin.base}"/>
        <path d="M 276 344 C 284 363, 316 363, 324 344" fill="none" stroke="${pal.trim}" stroke-width="5.5" stroke-linecap="round"/>
        <line x1="300" y1="358" x2="300" y2="444" stroke="${pal.trim}" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="300" cy="378" r="2.6" fill="${pal.btn}"/>
        <circle cx="300" cy="396" r="2.6" fill="${pal.btn}"/>
        <circle cx="300" cy="414" r="2.6" fill="${pal.btn}"/>
      `;
  }
}

/**
 * Generates an inline SVG group for a faceless participant avatar
 * centered at cx=300 with baseline flush at y=495.
 */
function avatar({ gender, seed, shirt } = {}) {
  const cleanSeed = assertSeed(seed);
  const g = resolveGender(gender, cleanSeed);

  // Independent salted rolls so sequential IDs do not correlate traits
  const skinRoll = rng(`${cleanSeed}:skin`)();
  const hairColorRoll = rng(`${cleanSeed}:hairColor`)();
  const hairStyleRoll = rng(`${cleanSeed}:hairStyle`)();
  const shirtStyleRoll = rng(`${cleanSeed}:shirtStyle`)();
  const topColorRoll = rng(`${cleanSeed}:topColor`)();
  const beardRoll = rng(`${cleanSeed}:beard`)();

  const skin = pickFrom(SKIN_TONES, skinRoll);
  const hair = pickFrom(HAIR_COLORS, hairColorRoll);

  const neckAndHead = `
    <rect x="283" y="308" width="34" height="58" rx="14" fill="${skin.base}"/>
    <path d="M 283 310 L 317 310 L 317 332 C 310 336, 290 336, 283 332 Z" fill="${skin.shadow}"/>
    <ellipse cx="251" cy="266" rx="7" ry="13" fill="${skin.shadow}"/>
    <ellipse cx="349" cy="266" rx="7" ry="13" fill="${skin.shadow}"/>
    <path d="M 252 256 C 252 212, 348 212, 348 256 C 348 294, 326 322, 300 322 C 274 322, 252 294, 252 256 Z" fill="${skin.base}"/>
  `;

  if (g === 'male') {
    const hairstyle = pickFrom(MALE_HAIRSTYLES, hairStyleRoll);
    const shirtStyle = (shirt && MALE_SHIRT_STYLES.includes(shirt))
      ? shirt
      : pickFrom(MALE_SHIRT_STYLES, shirtStyleRoll);
    const paletteList = MALE_STYLE_PALETTES[shirtStyle];
    const topPalette = pickFrom(paletteList, topColorRoll);
    const hasBeard = beardRoll < 0.45;

    return `
      <g>
        ${renderMaleShirt(shirtStyle, topPalette, skin)}
        ${neckAndHead}
        ${hasBeard ? renderBeard(hair) : ''}
        ${renderMaleHair(hairstyle, hair)}
      </g>
    `.trim();
  }

  const hairstyle = pickFrom(FEMALE_HAIRSTYLES, hairStyleRoll);
  const topColor = pickFrom(FEMALE_TOP_COLORS, topColorRoll);

  return `
    <g>
      ${renderFemaleHairBack(hairstyle, hair)}
      <path d="M 176 495 C 178 392, 232 344, 300 344 C 368 344, 422 392, 424 495 Z" fill="${topColor}"/>
      <path d="M 276 344 C 284 371, 316 371, 324 344 Z" fill="${skin.base}"/>
      ${neckAndHead}
      <circle cx="253" cy="279" r="3.6" fill="#D97706"/>
      <circle cx="347" cy="279" r="3.6" fill="#D97706"/>
      ${renderFemaleHairFront(hairstyle, hair)}
    </g>
  `.trim();
}

/**
 * Generates a single merged SVG <path> for the QR matrix synchronously.
 */
function qrSvg(value, { x = 0, y = 0, size = 62, dark = '#1E0F0D' } = {}) {
  const text = String(value || '').trim();
  if (!text) return '';
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const count = qr.modules.size;
  const cell = size / count;
  const segments = [];

  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.modules.get(row, col)) {
        const px = (x + col * cell).toFixed(2);
        const py = (y + row * cell).toFixed(2);
        const pw = (cell + 0.05).toFixed(2);
        segments.push(`M${px},${py}h${pw}v${pw}h-${pw}z`);
      }
    }
  }
  return `<path d="${segments.join('')}" fill="${dark}"/>`;
}

module.exports = {
  MALE_SHIRT_STYLES,
  MALE_HAIRSTYLES,
  FEMALE_HAIRSTYLES,
  SKIN_TONES,
  HAIR_COLORS,
  FEMALE_TOP_COLORS,
  rng,
  computeAvatarSeed,
  resolveGender,
  avatar,
  qrSvg
};
