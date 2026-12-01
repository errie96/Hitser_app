// Tests voor het bord (dichte kaarten) en het aparte tv-scherm
process.env.AUTO_REVEAL_MS = '5';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadServer, correctSlot, wrongSlot, setupGame } = require('./harness');

const TRACK = (year) => ({ title: 'Geheim nummer ' + year, artist: 'Geheime artiest', year, uri: 'spotify:track:tv' + year });
const tvStates = (srv, pin) => srv.emitted.filter(e => e.ev === 'tv_state' && e.to === 'tv:' + pin).map(e => e.data);
const lastTv = (srv, pin) => tvStates(srv, pin).pop();

test('tv-scherm: verbinden met een foute PIN geeft een melding', async () => {
  const srv = loadServer();
  const tv = srv.connect('tv');
  await tv.call('watch_room', { pin: '0000' });
  assert.match(tv.last('tv_error'), /Geen spel/);
  srv.restore();
});

test('tv-scherm: krijgt nooit het nummer vóór de onthulling, wel de dichte kaarten', async () => {
  const srv = loadServer();
  const { host, pin, players: [a, b] } = await setupGame(srv);
  const tv = srv.connect('tv');
  await tv.call('watch_room', { pin });
  assert.equal(tv.last('tv_state').board.status, 'idle');

  await host.call('new_track', { track: TRACK(1977) });
  const tlA = a.last('player_state').timeline;
  await a.call('submit_turn', { slotIndex: correctSlot(tlA, 1977) });
  const open = lastTv(srv, pin);
  const json = JSON.stringify(open);
  assert.ok(!json.includes('Geheim nummer'), 'titel mag niet naar de tv vóór de onthulling');
  assert.ok(!json.includes('1977'), 'jaartal mag niet naar de tv vóór de onthulling');
  assert.equal(open.board.status, 'open');
  assert.equal(open.board.allIn, false);
  const rowA = open.board.rows.find(r => r.name === 'Anna');
  assert.equal(rowA.picks.length, 1, 'Anna heeft een dichte kaart op tafel');
  assert.equal(rowA.picks[0].ok, undefined);

  await b.call('submit_turn', { slotIndex: wrongSlot(b.last('player_state').timeline, 1977) });
  assert.equal(lastTv(srv, pin).board.allIn, true);

  await host.call('reveal_track');
  const rev = lastTv(srv, pin).board;
  assert.equal(rev.status, 'revealed');
  assert.equal(rev.song.year, 1977);
  const ra = rev.rows.find(r => r.name === 'Anna'), rb = rev.rows.find(r => r.name === 'Bas');
  assert.equal(ra.picks[0].ok, true);
  assert.equal(ra.base.length, ra.timeline.length - 1, 'base = tijdlijn van vóór deze ronde');
  assert.equal(ra.timeline[ra.wonIndex].year, 1977);
  assert.equal(rb.picks[0].ok, false);
  assert.equal(rb.wonIndex, -1);
  srv.restore();
});

test('bord bij teams: inbraak staat als tweede dichte kaart in de rij van het team aan zet', async () => {
  const srv = loadServer();
  const { host, pin, players } = await setupGame(srv, { names: ['Anna', 'Bas', 'Cor', 'Dirk'], mode: 'teams' });
  const tv = srv.connect('tv');
  await tv.call('watch_room', { pin });
  await host.call('new_track', { track: TRACK(1994) });
  const states = players.map(p => p.last('player_state'));
  const ai = states.findIndex(s => s.tr.iAmActive);
  const tl = states[ai].tr.activeTimeline;
  const thief = players[states.findIndex(s => s.teamId !== states[ai].teamId)];
  await players[ai].call('submit_turn', { slotIndex: wrongSlot(tl, 1994) });
  await thief.call('submit_steal', { slotIndex: correctSlot(tl, 1994) });
  const open = lastTv(srv, pin).board;
  const activeRow = open.rows.find(r => r.key === states[ai].teamId);
  assert.deepEqual(activeRow.picks.map(p => p.key), ['active', 'steal']);
  assert.equal(activeRow.picks[1].badge, '⚡');

  await host.call('reveal_track');
  const rev = lastTv(srv, pin).board;
  const ar = rev.rows.find(r => r.key === states[ai].teamId);
  const tr = rev.rows.find(r => r.key !== states[ai].teamId);
  assert.equal(ar.picks.find(p => p.key === 'active').ok, false);
  assert.equal(ar.picks.find(p => p.key === 'steal').ok, true);
  assert.equal(tr.timeline[tr.wonIndex].year, 1994, 'gestolen kaart zit in de tijdlijn van het inbrekende team');
  assert.equal(tr.base.length, tr.timeline.length - 1);
  srv.restore();
});

test('host ziet dat er een tv-scherm is, en meldingen komen ook op de tv', async () => {
  const srv = loadServer();
  const { host, pin, players: [a] } = await setupGame(srv, { names: ['Anna'] });
  const tv = srv.connect('tv');
  await tv.call('watch_room', { pin });
  assert.ok(host.last('host_state').board, 'host krijgt hetzelfde bord');
  await host.call('new_track', { track: TRACK(1988) });
  await a.call('spiek', { pin, playerId: a.last('player_state').playerId, away: true });
  assert.ok(srv.emitted.some(e => e.to === 'tv:' + pin && e.ev === 'announce' && e.data.kind === 'spiek'));
  srv.restore();
});
