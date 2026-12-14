const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Resvg } = require('@resvg/resvg-js');
const {
  buildAvatarSvg,
  computeAvatarSeed,
  renderIdCardPngBuffer,
  resolveAvatarTraits
} = require('../lib/idCard');

const SEEDS = [
  'FEL27-0001-1',
  'FEL27-0002-1',
  'FEL27-0003-1',
  'FEL27-0004-1',
  'FEL27-0005-1',
  'FEL27-0006-1'
];

function shortHash(svg) {
  return crypto.createHash('sha256').update(svg).digest('hex').slice(0, 12);
}

async function run() {
  // 1. Verify empty/missing seeds throw loudly
  assert.throws(() => buildAvatarSvg('Male', ''), /non-empty seed/);
  assert.throws(() => buildAvatarSvg('Male', '   '), /non-empty seed/);
  assert.throws(() => buildAvatarSvg('Male', undefined), /non-empty seed/);
  assert.throws(() => computeAvatarSeed({}), /empty/);

  // 2. Verify email + name fallback when registrationId is not available yet
  const fallbackSeed = computeAvatarSeed({ email: 'student@aec.edu', name: 'Student One' });
  assert.equal(fallbackSeed, 'student@aec.edu|Student One');

  // 3. Verify 6 Male and 6 Female SVG hashes are all unique
  const maleHashes = [];
  const femaleHashes = [];

  console.log('=== MALE AVATAR HASHES ===');
  for (const seed of SEEDS) {
    const svg = buildAvatarSvg('Male', seed);
    const hash = shortHash(svg);
    const t = resolveAvatarTraits('Male', seed);
    maleHashes.push(hash);
    console.log(`${seed} | ${hash} | hair=${t.hairstyle} (${t.hairColor.name}) | skin=${t.skinTone.name} | shirt=${t.topColor.name} | beard=${t.hasBeard}`);
  }
  assert.equal(new Set(maleHashes).size, 6, 'All 6 male SVG hashes must differ');

  console.log('\n=== FEMALE AVATAR HASHES ===');
  for (const seed of SEEDS) {
    const svg = buildAvatarSvg('Female', seed);
    const hash = shortHash(svg);
    const t = resolveAvatarTraits('Female', seed);
    femaleHashes.push(hash);
    console.log(`${seed} | ${hash} | hair=${t.hairstyle} (${t.hairColor.name}) | skin=${t.skinTone.name} | top=${t.topColor.name} | earrings=${t.hasEarrings}`);
  }
  assert.equal(new Set(femaleHashes).size, 6, 'All 6 female SVG hashes must differ');

  // 4. Generate 6 Male + 6 Female ID cards in one composite PNG if --grid is passed
  if (process.argv.includes('--grid')) {
    const outPath = process.argv[process.argv.indexOf('--grid') + 1]
      || path.join(__dirname, '..', 'test-12-cards-grid.png');

    const maleNames = ['Arun Kumar', 'Bala Murugan', 'Karthik Raja', 'Praveen S', 'Surya Prakash', 'Vignesh K'];
    const femaleNames = ['Divya B', 'Keerthana R', 'Nandhini M', 'Sneha V', 'Harini S', 'Pavithra D'];
    const eventsList = [
      ['Technical Vision', 'Circuit Clash'],
      ['Innovation Arena'],
      ['Code the Chip'],
      ['Technical Brainwave', 'Signal Hunt'],
      ['Frequency Fusion'],
      ['Meme-O-Tronics']
    ];

    const cardImgs = [];
    for (let i = 0; i < SEEDS.length; i++) {
      const regId = SEEDS[i].replace(/-\d+$/, '');
      const buf = await renderIdCardPngBuffer({
        registrationId: regId,
        personNumber: 1,
        personName: maleNames[i],
        email: `male${i + 1}@aec.edu`,
        gender: 'Male',
        college: 'Annapoorana Engineering College',
        selectedEvents: eventsList[i],
        qrValue: regId,
        avatarSeed: SEEDS[i]
      });
      cardImgs.push(`data:image/png;base64,${buf.toString('base64')}`);
    }

    for (let i = 0; i < SEEDS.length; i++) {
      const regId = SEEDS[i].replace(/-\d+$/, '');
      const buf = await renderIdCardPngBuffer({
        registrationId: regId,
        personNumber: 1,
        personName: femaleNames[i],
        email: `female${i + 1}@aec.edu`,
        gender: 'Female',
        college: 'Annapoorana Engineering College',
        selectedEvents: eventsList[i],
        qrValue: regId,
        avatarSeed: SEEDS[i]
      });
      cardImgs.push(`data:image/png;base64,${buf.toString('base64')}`);
    }

    const cols = 6;
    const cardW = 260;
    const cardH = 364;
    const pad = 16;
    const totalW = cols * cardW + (cols + 1) * pad;
    const totalH = 2 * cardH + 3 * pad;

    const imgsSvg = cardImgs.map((uri, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = pad + col * (cardW + pad);
      const y = pad + row * (cardH + pad);
      return `<image href="${uri}" x="${x}" y="${y}" width="${cardW}" height="${cardH}"/>`;
    }).join('\n');

    const gridSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}"><rect width="100%" height="100%" fill="#F8FAFC"/>${imgsSvg}</svg>`;
    const resvg = new Resvg(gridSvg, { fitTo: { mode: 'width', value: 1680 } });
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, resvg.render().asPng());
    console.log(`\nSaved 12-card composite image: ${outPath}`);
  }

  console.log('\nPASS: All 6 male and 6 female avatar hashes are unique and empty seeds throw.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
