// Kamercode: altijd 4 willekeurige cijfers; tv en spelers komen erin met die code
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadServer } = require('./harness');

test('elk spel krijgt een willekeurige code van 4 cijfers, ook als iemand een eigen code meestuurt', async () => {
  const srv = loadServer();
  const host = srv.connect('host');
  await host.call('create_room', { code: 'KERST' });
  const pin = host.last('room_created').pin;
  assert.match(pin, /^\d{4}$/);
  const p = srv.connect('Anna');
  await p.call('join_room', { pin: ' ' + pin + ' ', name: 'Anna' });
  assert.equal(p.last('player_state').pin, pin);
  const tv = srv.connect('tv');
  await tv.call('watch_room', { pin });
  assert.equal(tv.last('tv_state').pin, pin);
  srv.restore();
});
