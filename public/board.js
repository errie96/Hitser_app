// =====================================================================
// Het Hitster-bord: tijdlijnen met dichte kaarten (zelfde opzet als de familiequiz)
// Gebruikt door het hostscherm (index.html) en het aparte tv-scherm (tv.html).
//
// - De maat van de kaarten ligt per ronde vast (doel + aantal rijen + schermgrootte),
//   dus de tijdlijnen krimpen of groeien niet tijdens het spel.
// - Een ingediende kaart ligt dicht (achterkant boven) rechts in de rij. Als iedereen klaar is,
//   schuift hij na 2 seconden naar de gekozen plek.
// - Bij het onthullen draaien de kaarten één voor één om: goed blijft liggen, fout valt van tafel.
//   Een gelukte inbraak vliegt daarna naar de tijdlijn van het team dat inbrak.
// =====================================================================
(function () {
  const PLACE_DELAY_MS = 2000;

  function cardTheme(year) {
    let c1, c2, fg = '#ffffff';
    if (year < 1970)      { c1 = '#f59e0b'; c2 = '#ef4444'; }
    else if (year < 1980) { c1 = '#ff7a18'; c2 = '#ff2e63'; }
    else if (year < 1990) { c1 = '#ff2e93'; c2 = '#a21caf'; }
    else if (year < 2000) { c1 = '#8b5cf6'; c2 = '#3b82f6'; }
    else if (year < 2010) { c1 = '#06b6d4'; c2 = '#2563eb'; }
    else if (year < 2020) { c1 = '#10b981'; c2 = '#0891b2'; }
    else                  { c1 = '#facc15'; c2 = '#fb923c'; fg = '#1a1200'; }
    return `--c1:${c1};--c2:${c2};--fg:${fg};`;
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const cardId = (c) => c.year + '|' + c.title + '|' + c.artist;
  const initials = (name) => String(name || '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';

  // ---------- Kaarten ----------
  function front(card) {
    const f = el('div', 'hb-face hb-front');
    if (card) {
      f.setAttribute('style', cardTheme(card.year));
      f.append(el('div', 'hb-artist', card.artist), el('div', 'hb-year', String(card.year)), el('div', 'hb-title', card.title));
    }
    return f;
  }
  function back() {
    const b = el('div', 'hb-face hb-back');
    const disc = el('div', 'hb-disc');
    disc.append(el('div', 'hb-label', 'HIT'));
    b.append(disc);
    return b;
  }
  function openCard(card, k) {
    const slot = el('div', 'hb-slot');
    slot.dataset.k = k;
    const c = el('div', 'hb-card');
    c.append(front(card));
    slot.append(c);
    return slot;
  }
  function pendingCard(song, pick) {
    const slot = el('div', 'hb-slot pending');
    slot.dataset.k = 'pick:' + pick.key;
    slot.style.setProperty('--pc', pick.color || '#8b5cf6');
    const c = el('div', 'hb-card');
    c.append(front(song), back());
    slot.append(c);
    if (pick.badge) slot.append(el('span', 'hb-badge', pick.badge));
    return slot;
  }

  // ---------- Maat: vast per ronde ----------
  function computeSize(box, b, opts) {
    const rows = Math.max(1, b.rows.length);
    const longest = Math.max(0, ...b.rows.map(r => Math.max(r.timeline.length, r.base.length)));
    // Ruimte voor het doel plus de dichte kaarten (bij teams: plek van het team én van de inbreker)
    const extra = b.mode === 'teams' ? 2 : 1;
    const most = b.target ? Math.max(6, b.target + extra) : Math.max(9, longest + 3);
    const W = box.clientWidth || 600;
    const stacked = W < 560;
    const nameW = stacked ? 0 : Math.round(Math.min(opts.nameMax || 210, Math.max(130, W * 0.15)));
    const H = opts.height ? opts.height() : window.innerHeight * 0.6;
    const chrome = stacked ? 52 : 22;
    let size = Math.min(opts.max || 220, (H - (rows - 1) * 10) / rows - chrome, (W - nameW - 30) / (most * 1.09));
    size = Math.max(34, Math.floor(size));
    // Smal scherm (telefoon): leesbare kaarten, de rij mag dan opzij scrollen
    if (stacked) size = Math.round(Math.max(56, Math.min(84, W / 5.2)));
    return { size, nameW, stacked };
  }

  // ---------- Tekenen ----------
  function render(box, b, opts) {
    opts = opts || {};
    const st = box._hb || (box._hb = { key: null, timers: [], dropped: new Set(), allInAt: new Map(), placeTimer: null, revRound: null, revMode: null, animating: false });
    st.last = b;
    st.opts = opts;
    if (!st.resizeHooked) {
      st.resizeHooked = true;
      let t = null;
      window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (!st.animating && st.last) { st.key = null; render(box, st.last, st.opts); } }, 120); });
    }
    if (!b || !b.rows || b.status === 'lobby') { box.replaceChildren(); st.key = null; return; }

    const round = b.round;
    const rev = b.status === 'revealed';

    // Onthullen: animeren als we deze ronde nog dicht zagen liggen, anders meteen de eindstand
    if (!rev) { st.revRound = null; st.revMode = null; }
    else if (st.revRound !== round) {
      st.revRound = round;
      st.revMode = st.lastStatus === 'open' && st.lastRound === round && !reduceMotion() ? 'anim' : 'final';
    }
    st.lastStatus = b.status;
    st.lastRound = round;
    // Ongedaan gemaakt of al een volgend nummer tijdens het omdraaien: animatie afbreken
    if (st.animating && !rev) { st.animating = false; st.timers.forEach(clearTimeout); st.timers = []; }
    if (st.animating) return;   // tijdens het omdraaien niets verbouwen; de eindstand gebruikt daarna de nieuwste gegevens

    // Dicht rechts, of al op de gekozen plek (2 seconden nadat iedereen klaar is)
    let placed = false;
    clearTimeout(st.placeTimer);
    if (b.status === 'open') {
      if (!b.allIn) st.allInAt.delete(round);
      else if (!st.allInAt.has(round)) st.allInAt.set(round, Date.now());
      const wait = b.allIn ? PLACE_DELAY_MS - (Date.now() - st.allInAt.get(round)) : 0;
      placed = b.allIn && wait <= 0;
      if (b.allIn && wait > 0) st.placeTimer = setTimeout(() => render(box, st.last, st.opts), wait + 20);
    }

    const { size, nameW, stacked } = computeSize(box, b, opts);
    const final = rev && st.revMode === 'final';   // eindstand na het omdraaien
    const key = JSON.stringify([round, b.status, st.revMode, placed, size, nameW, b.target, b.song,
      b.rows.map(r => [r.key, r.name, r.sub, r.connected, r.active, r.tokens, r.color, r.wonIndex,
        (final ? r.timeline : r.base).map(cardId), r.picks.map(p => [p.key, p.slot, p.ok, p.badge])])]);
    if (key === st.key) return;
    st.key = key;
    st.timers.forEach(clearTimeout);
    st.timers = [];

    box.style.setProperty('--hc', size + 'px');
    box.style.setProperty('--hname', nameW + 'px');
    box.classList.toggle('hb-stacked', stacked);

    // FLIP: oude plek van elke kaart onthouden, zodat kaarten zichtbaar naar hun nieuwe plek schuiven
    const oldRects = new Map();
    box.querySelectorAll('.hb-slot[data-k]').forEach(n => oldRects.set(n.dataset.k, n.getBoundingClientRect()));
    box.replaceChildren();
    const pendings = [];

    b.rows.forEach(r => {
      const row = el('div', 'hb-row' + (r.active ? ' on' : '') + (r.connected ? '' : ' off'));
      row.style.setProperty('--tc', r.color);
      const who = el('div', 'hb-who');
      const av = el('div', 'hb-av', initials(r.name));
      const txt = el('div', 'hb-txt');
      const line = final ? r.timeline : r.base;
      txt.append(el('div', 'hb-name', (r.active ? '▶ ' : '') + r.name));
      if (r.sub) txt.append(el('div', 'hb-sub', r.sub));
      const meta = el('div', 'hb-count');
      meta.append(el('b', '', `${line.length}${b.target ? ' / ' + b.target : ''}`), document.createTextNode(' kaarten'));
      txt.append(meta);
      const tok = el('div', 'hb-tokens', `🪙 ${r.tokens} fiche${r.tokens === 1 ? '' : 's'}`);
      if (!r.connected) tok.append(el('span', 'hb-off', ' · offline'));
      txt.append(tok);
      who.append(av, txt);

      const cards = el('div', 'hb-cards');
      if (final) {
        line.forEach((c, i) => {
          const isWon = rev && i === r.wonIndex;
          // De gewonnen kaart krijgt de sleutel van de kaart die omdraaide, zodat hij (bij inbreken) naar deze rij vliegt
          const winPick = isWon ? findWinningPick(b) : null;
          const o = openCard(c, winPick ? 'pick:' + winPick.key : r.key + '|' + cardId(c));
          if (isWon) o.classList.add('won');
          cards.append(o);
        });
      } else {
        const picks = r.picks;
        const mk = (p) => {
          const n = pendingCard(rev ? b.song : null, p);
          const dk = round + '|' + p.key;
          if (!rev && !st.dropped.has(dk)) { st.dropped.add(dk); n.classList.add('drop-in'); }
          if (rev) pendings.push({ el: n, ok: !!p.ok });
          return n;
        };
        if (!rev && !placed) {
          line.forEach(c => cards.append(openCard(c, r.key + '|' + cardId(c))));
          picks.forEach((p, i) => { const n = mk(p); if (i === 0) n.classList.add('parked'); cards.append(n); });
        } else {
          const atEnd = [];
          line.forEach((c, i) => {
            picks.filter(p => p.slot === i).forEach(p => cards.append(mk(p)));
            cards.append(openCard(c, r.key + '|' + cardId(c)));
          });
          picks.filter(p => p.slot === null || p.slot === undefined || p.slot >= line.length).forEach(p => atEnd.push(p));
          atEnd.forEach(p => { const n = mk(p); if (p.slot === null || p.slot === undefined) n.classList.add('parked'); cards.append(n); });
        }
      }
      row.append(who, cards);
      box.append(row);
    });

    // Schuiven vanaf de oude plek
    if (oldRects.size && !reduceMotion()) {
      box.querySelectorAll('.hb-slot[data-k]').forEach(n => {
        const o = oldRects.get(n.dataset.k);
        if (!o) return;
        const nw = n.getBoundingClientRect();
        const dx = o.left - nw.left, dy = o.top - nw.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        n.classList.remove('drop-in');
        if (n.animate) n.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(0.34, 1.3, 0.64, 1)' });
      });
    }

    // Omdraaien, één voor één
    if (rev && st.revMode === 'anim') {
      if (!pendings.length) { st.revMode = 'final'; st.key = null; return render(box, st.last, st.opts); }
      st.animating = true;
      const startAt = 700;
      const gap = Math.max(550, Math.min(950, 3400 / pendings.length));
      pendings.forEach((p, i) => {
        st.timers.push(setTimeout(() => {
          p.el.classList.add('flipped', p.ok ? 'good' : 'bad');
          if (!p.ok) st.timers.push(setTimeout(() => p.el.classList.add('gone'), 1500));
        }, startAt + i * gap));
      });
      const done = startAt + (pendings.length - 1) * gap + 2600;
      st.timers.push(setTimeout(() => {
        st.animating = false;
        st.revMode = 'final';
        st.key = null;
        render(box, st.last, st.opts);
      }, done));
    }
  }

  function findWinningPick(b) {
    for (const r of b.rows) for (const p of r.picks) if (p.ok) return p;
    return null;
  }

  // ---------- Kop boven het bord ----------
  function teamOutcome(r) {
    if (r.outcome === 'active') {
      return `✅ ${r.activeTeamName} legt hem goed.` + (r.stealStatus === 'stolen' ? ` De inbraak van ${r.stealTeamName} mislukt.` : '');
    }
    if (r.outcome === 'stolen') return `⚡ ${r.stealTeamName} breekt in en pakt de kaart!`;
    return '❌ Niemand had hem goed. De kaart gaat van tafel.';
  }

  function headline(s) {
    const b = s.board || {};
    const teams = s.settings && s.settings.mode === 'teams';
    const target = s.settings && s.settings.target;
    const goal = target ? `Wie als eerste ${target} kaarten heeft, wint.` : '';
    if (s.winner) {
      const n = s.winner.names;
      return { title: `🏆 ${n.join(' & ')} ${n.length > 1 ? 'winnen' : 'wint'}!`, sub: b.song ? `Laatste nummer: ${b.song.title} · ${b.song.artist} · ${b.song.year}` : '', tone: 'win' };
    }
    if (s.state === 'LOBBY') return { title: 'Wachten tot de host start…', sub: '' };
    if (b.status === 'idle') return { title: s.turn ? '🎵 Klaar voor het volgende nummer' : '🎵 Klaar voor het eerste nummer', sub: goal };
    if (b.status === 'open') {
      if (s.swap) return { title: '🔄 Ander nummer…', sub: `${s.swap.byName} zet 3 fiches in voor een ander nummer.` };
      let sub;
      if (teams && s.tr) {
        sub = `${s.tr.activeTeamName} is aan zet (${s.tr.activePlayerName})`;
        if (s.tr.submitted) {
          if (s.tr.stealStatus === 'pending') sub += ` · ${s.tr.oppTeamName} mag inbreken…`;
          else if (s.tr.stealStatus === 'stolen') sub += ` · ⚡ ${s.tr.stealTeamName} breekt in!`;
          else sub += ' · geen inbraak';
        }
      } else {
        const st = s.status || {};
        sub = b.allIn ? 'Iedereen heeft gekozen!' : `${st.submitted || 0} van ${st.total || 0} ingediend`;
      }
      return { title: '🎵 Welk jaar komt dit nummer uit?', sub: sub + (goal ? ' · ' + goal : '') };
    }
    if (b.status === 'revealed' && b.song) {
      let sub;
      const r = s.reveal || {};
      if (teams && r.outcome) sub = teamOutcome(r);
      else if (r.exactWinners && r.exactWinners.length) sub = `🎯 Exact jaartal: ${r.exactWinners.join(', ')}. Alleen zij krijgen de kaart.`;
      else {
        const good = b.rows.filter(x => x.picks.some(p => p.ok)).map(x => x.name.replace(/ 👀$/, ''));
        sub = good.length ? `✅ Goed gelegd: ${good.join(', ')}` : '❌ Niemand had hem goed.';
      }
      return { title: `🎵 ${b.song.title} · ${b.song.artist} · ${b.song.year}`, sub, tone: 'reveal' };
    }
    return { title: '', sub: '' };
  }

  function renderHead(container, s) {
    const h = headline(s);
    const key = JSON.stringify(h);
    if (container.dataset.key === key) return;
    container.dataset.key = key;
    container.className = 'hb-head' + (h.tone ? ' ' + h.tone : '');
    container.replaceChildren(el('div', 'hb-head-title', h.title), el('div', 'hb-head-sub', h.sub));
  }

  window.HitsterBoard = { render, renderHead, headline, cardTheme };
})();
