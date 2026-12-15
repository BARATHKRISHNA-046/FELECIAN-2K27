const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Resvg } = require('@resvg/resvg-js');
const { rng, computeAvatarSeed, resolveGender, avatar } = require('../lib/card');
const { cardLight, CARD_EVENT_INFO } = require('../lib/card-light');
const {
  buildParticipantCardSvg,
  renderIdCardPngBuffer,
  resolveEventTypeNames,
  getLogoDataUri
} = require('../lib/cardRender');

const ARTIFACT_DIR = process.argv[2] || path.join(__dirname, '..');

function shortHash(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 12);
}

function getFontFiles() {
  return ['Manrope-Regular.ttf', 'Manrope-Bold.ttf']
    .map((f) => path.join(__dirname, '..', 'fonts', f))
    .filter((p) => fs.existsSync(p));
}

function buildCompositeGridSvg(cardSvgs, cols = 4, cardW = 300, cardH = 450, gap = 24) {
  const rows = Math.ceil(cardSvgs.length / cols);
  const totalW = cols * cardW + (cols + 1) * gap;
  const totalH = rows * cardH + (rows + 1) * gap;
  const cells = cardSvgs.map((svgStr, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = gap + col * (cardW + gap);
    const y = gap + row * (cardH + gap);
    const inner = svgStr
      .replace(/^<\?xml[^>]*>\s*/i, '')
      .replace('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900">', `<svg x="${x}" y="${y}" width="${cardW}" height="${cardH}" viewBox="0 0 600 900">`);
    return inner;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}">
    <rect x="0" y="0" width="${totalW}" height="${totalH}" fill="#DCE3EE"/>
    ${cells.join('\n')}
  </svg>`;
}

function readPngDimensions(buf) {
  assert.equal(buf.toString('hex', 0, 8), '89504e470d0a1a0a', 'Buffer must be a valid PNG');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

async function run() {
  // 1. Seed validation guards
  assert.throws(() => rng(''), /non-empty/);
  assert.throws(() => rng('   '), /non-empty/);
  assert.throws(() => rng(undefined), /non-empty/);
  assert.throws(() => avatar({ gender: 'male', seed: '' }), /non-empty/);
  assert.throws(() => cardLight({ name: 'Test', seed: '' }), /non-empty/);
  assert.throws(() => computeAvatarSeed({}), /Cannot compute avatar seed/);

  // 2. Determinism and fallback seed check
  const fallback = computeAvatarSeed({ email: 'User@AEC.edu', name: 'Test Student' });
  assert.equal(fallback, 'user@aec.edu:test student');
  assert.equal(cardLight({ name: 'A', regId: 'FEL27-0001', seed: 'FEL27-0001-1', gender: 'male', eventNames: ['Paper Presentation'] }),
    cardLight({ name: 'A', regId: 'FEL27-0001', seed: 'FEL27-0001-1', gender: 'male', eventNames: ['Paper Presentation'] }));

  // 3. Config check
  assert.equal(CARD_EVENT_INFO.date, 'Fri, 19 Feb 2027');
  assert.equal(CARD_EVENT_INFO.venueSub, 'AEC Salem');

  // 4. Event ID/name -> human-readable event TYPE resolution
  const mappedTypes = resolveEventTypeNames([
    'Technical Vision', 'Innovation Arena', 'Circuit Clash', 'Technical Brainwave',
    'Code the Chip', 'Signal Hunt', 'Frequency Fusion', 'Meme-O-Tronics'
  ]);
  assert.deepEqual(mappedTypes, [
    'Paper Presentation', 'Project Expo', 'Circuit Debugging', 'Technical Quiz',
    'Embedded Coding', 'Tech Treasure Hunt', 'Connections / Rapid Fire', 'Meme Creation'
  ]);

  // 5. Logo Data URI & PNG 1200x1800 verification
  const logoDataUri = getLogoDataUri();
  assert.ok(logoDataUri.startsWith('data:image/jpeg;base64,'), 'aec-logo.jpg must load as base64 data URI');

  const pngBuf = await renderIdCardPngBuffer({
    registrationId: 'FEL27-0001',
    personNumber: 1,
    personName: 'BARATH KRISHNA',
    email: 'barath@aec.edu',
    gender: 'Male',
    college: 'Annapoorana Engineering College, Salem',
    selectedEvents: ['Technical Vision', 'Code the Chip']
  });
  const dims = readPngDimensions(pngBuf);
  assert.deepEqual(dims, { width: 1200, height: 1800 }, 'PNG output must be 1200x1800');
  console.log(`PNG verified: ${dims.width}x${dims.height} (${pngBuf.length} bytes)`);

  // Fallback chip test when logoDataUri is omitted
  const chipFallbackSvg = cardLight({
    name: 'Fallback Chip Test',
    college: 'AEC Salem',
    regId: 'FEL27-0099',
    eventNames: ['Technical Quiz'],
    gender: 'female',
    seed: 'FEL27-0099-1',
    logoDataUri: ''
  });
  assert.ok(chipFallbackSvg.includes('#F59E0B') && !chipFallbackSvg.includes('<image '), 'Empty logoDataUri should fall back to chip icon');

  // 6. Generate 6 Male + 6 Female cards & verify all 12 SVG hashes differ
  const males = [
    { regId: 'FEL27-0101', name: 'Arun Kumar', college: 'Annapoorana Engineering College, Salem', events: ['Paper Presentation', 'Technical Quiz', 'Project Expo'] },
    { regId: 'FEL27-0102', name: 'Karthikeyan Selvam', college: 'Government College of Engineering, Salem', events: ['Project Expo'] },
    { regId: 'FEL27-0103', name: 'Vignesh R', college: 'Sona College of Technology, Salem', events: ['Circuit Debugging', 'Tech Treasure Hunt'] },
    { regId: 'FEL27-0104', name: 'Mohamed Faizal', college: 'Kongu Engineering College, Erode', events: ['Technical Quiz', 'Meme Creation', 'Embedded Coding', 'Project Expo'] },
    { regId: 'FEL27-0105', name: 'Surya Prakash', college: 'Vivekanandha College of Engineering, Namakkal', events: ['Embedded Coding', 'Project Expo'] },
    { regId: 'FEL27-0106', name: 'Dinesh Babu', college: 'Muthayammal Engineering College, Rasipuram', events: ['Meme Creation', 'Tech Treasure Hunt', 'Paper Presentation'] }
  ];
  const females = [
    { regId: 'FEL27-0201', name: 'Priya Dharshini', college: 'Sona College of Technology, Salem', events: ['Circuit Debugging', 'Tech Treasure Hunt', 'Paper Presentation', 'Project Expo', 'Meme Creation'] },
    { regId: 'FEL27-0202', name: 'Meena S', college: 'Kongu Engineering College, Erode', events: ['Paper Presentation', 'Connections / Rapid Fire'] },
    { regId: 'FEL27-0203', name: 'Kanika Sri', college: 'Annapoorana Engineering College, Salem', events: ['Technical Quiz'] },
    { regId: 'FEL27-0204', name: 'Akshaya Priya M', college: 'Government College of Technology, Coimbatore', events: ['Project Expo', 'Paper Presentation', 'Embedded Coding'] },
    { regId: 'FEL27-0205', name: 'Harini Lakshmi', college: 'Paavai Engineering College, Namakkal', events: ['Tech Treasure Hunt', 'Circuit Debugging'] },
    { regId: 'FEL27-0206', name: 'Nandhini Devi K', college: 'Vivekanandha College of Engineering, Namakkal', events: ['Embedded Coding', 'Technical Quiz', 'Project Expo'] }
  ];

  const allCardSvgs = [];
  const maleHashes = [];
  const femaleHashes = [];

  console.log('\n=== 6 MALE CARDS ===');
  for (const m of males) {
    const seed = `${m.regId}-1`;
    const cardSvg = cardLight({ ...m, eventNames: m.events, gender: 'male', seed, logoDataUri });
    const h = shortHash(cardSvg);
    const avH = shortHash(avatar({ gender: 'male', seed }));
    maleHashes.push(h);
    allCardSvgs.push(cardSvg);
    console.log(`${seed} | card=${h} | avatar=${avH} | name=${m.name}`);
  }
  assert.equal(new Set(maleHashes).size, 6, 'All 6 male SVG hashes must differ');

  console.log('\n=== 6 FEMALE CARDS ===');
  for (const f of females) {
    const seed = `${f.regId}-1`;
    const cardSvg = cardLight({ ...f, eventNames: f.events, gender: 'female', seed, logoDataUri });
    const h = shortHash(cardSvg);
    const avH = shortHash(avatar({ gender: 'female', seed }));
    femaleHashes.push(h);
    allCardSvgs.push(cardSvg);
    console.log(`${seed} | card=${h} | avatar=${avH} | name=${f.name}`);
  }
  assert.equal(new Set(femaleHashes).size, 6, 'All 6 female SVG hashes must differ');
  assert.equal(new Set([...maleHashes, ...femaleHashes]).size, 12, 'All 12 SVG hashes must be unique');

  const fontFiles = getFontFiles();
  const composite12Svg = buildCompositeGridSvg(allCardSvgs, 4, 300, 450, 20);
  const png12 = new Resvg(composite12Svg, {
    font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Manrope' }
  }).render().asPng();
  const out12 = path.join(ARTIFACT_DIR, 'test-12-cards-light.png');
  fs.writeFileSync(out12, png12);
  console.log(`\nSaved 12-card composite: ${out12}`);

  // 7. Edge cases + Team of 3
  const edgeLongName = buildParticipantCardSvg({
    registrationId: 'FEL27-0901',
    personNumber: 1,
    personName: 'Subramaniyan Venkataramanathan', // 29 chars
    gender: 'Male',
    college: 'Annapoorana Engineering College Autonomous, Sankari Main Road, Periyaseeragapadi, Salem 636308', // 94 chars
    selectedEvents: [
      'Technical Vision', 'Innovation Arena', 'Circuit Clash', 'Technical Brainwave',
      'Code the Chip', 'Signal Hunt', 'Frequency Fusion', 'Meme-O-Tronics'
    ]
  });
  assert.ok(edgeLongName.includes('>8 events participant<'), '8 events must show "8 events participant"');
  assert.ok(edgeLongName.includes('>+6<'), '8 events must show "+6" chip');

  const edgeOtherGender = buildParticipantCardSvg({
    registrationId: 'FEL27-0902',
    personNumber: 1,
    personName: 'Sam Alex',
    gender: 'Other',
    college: 'PSG College of Technology, Coimbatore',
    selectedEvents: ['Technical Vision', 'Signal Hunt']
  });
  assert.ok(resolveGender('Other', 'FEL27-0902-1') === 'male' || resolveGender('Other', 'FEL27-0902-1') === 'female');

  const teamMembers = ['Aarav N', 'Bhavana K', 'Charan R'];
  const teamSvgs = teamMembers.map((tName, idx) => buildParticipantCardSvg({
    registrationId: 'FEL27-0500',
    personNumber: idx + 1,
    personName: tName,
    gender: idx === 0 ? 'Male' : 'Other',
    college: 'Mahendra Engineering College, Namakkal',
    selectedEvents: ['Innovation Arena', 'Code the Chip', 'Technical Brainwave']
  }));
  const teamAvatarHashes = teamMembers.map((_, idx) => shortHash(avatar({
    gender: resolveGender(idx === 0 ? 'Male' : 'Other', `FEL27-0500-${idx + 1}`),
    seed: `FEL27-0500-${idx + 1}`
  })));
  assert.equal(new Set(teamAvatarHashes).size, 3, 'Team of 3 must produce 3 different avatars');
  console.log('\n=== EDGE CASES & TEAM OF 3 ===');
  console.log('Team avatar hashes:', teamAvatarHashes.join(', '));

  const edgeCompositeSvg = buildCompositeGridSvg([edgeLongName, edgeOtherGender, ...teamSvgs], 3, 300, 450, 20);
  const pngEdge = new Resvg(edgeCompositeSvg, {
    font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Manrope' }
  }).render().asPng();
  const outEdge = path.join(ARTIFACT_DIR, 'test-edge-cases-light.png');
  fs.writeFileSync(outEdge, pngEdge);
  console.log(`Saved edge-case composite: ${outEdge}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
