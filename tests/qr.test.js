// Tests voor de eigen QR-generator (public/qr.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const qr = require('../public/qr.js');

test('een join-link wordt een kleine QR-code met de drie hoekvierkanten', () => {
  const m = qr.build('https://hitster.voorbeeld.nl/?pin=1234');
  assert.equal(m.size, m.version * 4 + 17);
  assert.ok(m.version <= 4, 'kleine code, goed te scannen van afstand');
  const finderOk = (x0, y0) => {
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      const d = Math.max(Math.abs(x - 3), Math.abs(y - 3));
      if (m.modules[y0 + y][x0 + x] !== (d !== 2)) return false;
    }
    return true;
  };
  assert.ok(finderOk(0, 0) && finderOk(m.size - 7, 0) && finderOk(0, m.size - 7));
});

test('SVG heeft een witte rand en zwarte blokjes', () => {
  const svg = qr.svg('https://x.nl/?pin=0042', { border: 2 });
  assert.match(svg, /^<svg[^>]+viewBox="0 0 29 29"/);
  assert.match(svg, /fill="#fff"/);
  assert.match(svg, /<path d="M/);
});

test('te lange tekst geeft een nette fout', () => {
  assert.throws(() => qr.build('x'.repeat(2000)), /te lang/);
});
