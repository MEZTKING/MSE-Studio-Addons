// Quick playtest on the phone: goldfish the open deck – opening hands, keep or
// mulligan, play turns (draw, play, tap, discard, life and poison) – and the
// odds of having the cards you need by a turn. Your cards as they're drawn
// (when the phone has the pictures), real cards as text. Nothing is changed
// in the deck and nothing goes anywhere.
(function () {
  'use strict';
  var PT = window.Playtest;
  var app = document.getElementById('app');
  var cards = [];                 // {id, name, super_type, sub_type, rule_text, cost, pt, roles, pic}
  var game = null, commander = null, onPlay = true, freeMull = true, picked = null;
  var oddsWhat = 'Lands', oddsAtLeast = 3;

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }

  function start() {
    Promise.all([MseStudio.app(), MseStudio.cards(), MseStudio.deckExport()]).then(function (r) {
      if (r[0].dark) document.documentElement.classList.add('dark');
      var exp = {};
      (r[2].cards || []).forEach(function (e) { if (e.id && !(e.id in exp)) exp[e.id] = e; });
      // your cards (not tokens, not back cards: they travel with their front), then real cards once per copy
      r[1].forEach(function (c) {
        var e = exp[c.id] || {};
        if (PT.isToken(c) || e.back_of) return;
        cards.push({ id: c.id, name: c.name, super_type: c.super_type, sub_type: c.sub_type, rule_text: c.rule_text,
          cost: c.casting_cost, pt: [c.power, c.toughness].filter(Boolean).join('/'), roles: e.roles || [], pic: null });
      });
      (r[2].cards || []).filter(function (e) { return e.real; }).forEach(function (e) {
        var tl = String(e.type_line || ''), dash = tl.indexOf(' — ');
        var card = { id: e.id, name: e.name, super_type: dash < 0 ? tl : tl.slice(0, dash), sub_type: dash < 0 ? '' : tl.slice(dash + 3),
          rule_text: e.rules_text || '', cost: String(e.mana_cost || '').replace(/[{}]/g, ''), pt: [e.power, e.toughness].filter(Boolean).join('/'),
          roles: e.roles || [], pic: null, real: true };
        for (var n = 0; n < (e.count || 1); n++) cards.push(card);
      });
      var first = cards.findIndex(PT.canBeCommander);
      commander = first >= 0 ? first : null;
      newGame();
      return pictures();
    }).catch(function (e) {
      app.textContent = '';
      app.appendChild(el('p', { text: "Quick playtest couldn't read the deck: " + ((e && e.message) || e) }));
    });
  }

  // the cards' drawn pictures, where the phone has them (an older app has no MseStudio.picture)
  function pictures() {
    if (typeof MseStudio.picture !== 'function') return;
    var own = cards.filter(function (c) { return !c.real; });
    return Promise.all(own.map(function (c) {
      return MseStudio.picture(c.id).then(function (u) { c.pic = u; }, function () {});
    })).then(show);
  }

  function population() { return cards.map(function (_, i) { return i; }).filter(function (i) { return i !== commander; }); }

  function newGame() {
    game = new PT.Game(cards.map(function (_, i) { return i; }), { commander: commander, free_mulligan: freeMull });
    picked = null;
    show();
  }

  // ------------------------------------------------------------------ the table
  function cardView(i, zone) {
    var c = cards[i];
    var box = el('div', { class: 'pcard' + (game.tapped.has(i) ? ' tapped' : '') + (picked && picked[0] === i && picked[1] === zone ? ' pick' : '') });
    if (c.pic) box.appendChild(el('img', { src: c.pic, alt: c.name }));
    else {
      box.appendChild(el('div', { class: 't' }, [el('b', { text: c.name }), [c.cost, c.super_type].filter(Boolean).join(' · '),
        el('div', { text: c.pt }), el('div', { class: 'muted', text: String(c.rule_text || '').slice(0, 140) })]));
    }
    box.addEventListener('click', function () { tapCard(i, zone); });
    return box;
  }

  function tapCard(i, zone) {
    if (zone === 'hand' && game.to_bottom > 0) { game.bottom(i); return show(); }
    if (zone === 'battlefield' && !(picked && picked[0] === i)) { game.tap(i); picked = [i, zone]; return show(); }
    picked = picked && picked[0] === i && picked[1] === zone ? null : [i, zone];
    show();
  }

  function actions() {
    if (!picked) return null;
    var i = picked[0], z = picked[1], c = cards[i];
    var list = [];
    if (z === 'command') {
      list.push(['Cast to battlefield', function () {
        if (game.battlefield.indexOf(i) < 0) game.battlefield.push(i);
        game.log.push('Cast ' + c.name);
      }], ['Put into hand', function () {
        if (game.hand.indexOf(i) < 0) game.hand.push(i);
        game.log.push(c.name + ' to hand');
      }]);
    } else if (z === 'hand') {
      list.push(['Play it', function () { game.play(i); }], ['Discard', function () { game.discard(i); }],
        ['On top of the library', function () { game.to_top(i); }], ['To the bottom', function () { game.to_library_bottom(i); }]);
      if (i === commander) {
        list.push(['Back to command zone', function () {
          var idx = game.hand.indexOf(i); if (idx >= 0) game.hand.splice(idx, 1);
          game.log.push(c.name + ' to command zone');
        }]);
      }
    } else if (z === 'battlefield') {
      list.push([game.tapped.has(i) ? 'Untap' : 'Tap', function () { game.tap(i); }], ['To the graveyard', function () { game.discard(i); }],
        ['Back to hand', function () { game.to_hand(i); }]);
      if (i === commander) {
        list.push(['Back to command zone', function () {
          var idx = game.battlefield.indexOf(i); if (idx >= 0) game.battlefield.splice(idx, 1);
          game.tapped.delete(i);
          game.log.push(c.name + ' to command zone');
        }]);
      }
    } else if (z === 'graveyard') {
      list.push(['Back to hand', function () { game.to_hand(i); }]);
      if (i === commander) {
        list.push(['Back to command zone', function () {
          var idx = game.graveyard.indexOf(i); if (idx >= 0) game.graveyard.splice(idx, 1);
          game.log.push(c.name + ' to command zone');
        }]);
      }
    }
    return el('div', { class: 'finding' }, [el('strong', { text: c.name }), el('div', { class: 'row' }, list.map(function (a) {
      return el('button', { class: 'small', onclick: function () { a[1](); picked = null; show(); } }, [a[0]]);
    }))]);
  }

  function counter(label, get, set) {
    return el('div', { class: 'counter' }, [label,
      el('button', { class: 'small', onclick: function () { set(get() - 1); show(); } }, ['−']),
      el('strong', { text: String(get()) }),
      el('button', { class: 'small', onclick: function () { set(get() + 1); show(); } }, ['+'])]);
  }

  function show() {
    app.textContent = '';
    if (!cards.length) { app.appendChild(el('p', { text: 'The deck has no cards to play yet.' })); return; }
    var cmd = el('select', { onchange: function () { commander = cmd.value === '' ? null : parseInt(cmd.value, 10); newGame(); } });
    cmd.appendChild(el('option', { value: '' }, ['No commander']));
    var named = {};
    cards.forEach(function (c, i) {
      if (PT.canBeCommander(c) && !named[c.name]) { named[c.name] = 1; cmd.appendChild(el('option', { value: String(i), selected: i === commander ? 'selected' : null }, [c.name])); }
    });
    var play = el('select', { onchange: function () { onPlay = play.value === 'play'; } }, [
      el('option', { value: 'play', selected: onPlay ? 'selected' : null }, ['On the play']),
      el('option', { value: 'draw', selected: onPlay ? null : 'selected' }, ['On the draw'])]);
    var free = el('input', { type: 'checkbox' });
    free.checked = freeMull;
    free.style.width = 'auto';
    free.addEventListener('change', function () { freeMull = free.checked; game.free_mulligan = freeMull; });
    app.appendChild(el('div', { class: 'row' }, [el('div', { class: 'grow' }, [cmd]), play]));
    app.appendChild(el('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--fg)' }, [free, 'The first mulligan is free (multiplayer)']));

    app.appendChild(el('div', { class: 'row', style: 'margin:10px 0' }, [
      el('button', { onclick: newGame }, ['New game']),
      game.turn === 0 ? el('button', { class: 'plain', onclick: function () { game.mulligan(); picked = null; show(); } }, ['Mulligan']) : null,
      el('button', { class: 'plain', disabled: game.to_bottom ? 'disabled' : null, onclick: function () { game.next_turn(onPlay); picked = null; show(); } }, ['Next turn']),
      el('button', { class: 'plain', onclick: function () { game.draw(1); show(); } }, ['Draw']),
    ]));
    app.appendChild(el('div', { class: 'row' }, [
      el('span', { text: 'Turn ' + game.turn + ' · library ' + game.library.length }),
      counter('Life', function () { return game.life; }, function (v) { game.life = v; }),
      counter('Poison', function () { return game.poison; }, function (v) { game.poison = Math.max(0, v); }),
    ]));
    if (game.to_bottom) app.appendChild(el('p', { class: 'kind-question', text: 'Tap ' + game.to_bottom + ' card' + (game.to_bottom > 1 ? 's' : '') + ' in your hand to put on the bottom.' }));
    if (commander !== null) {
      var inPlay = game.hand.indexOf(commander) >= 0 || game.battlefield.indexOf(commander) >= 0 || game.graveyard.indexOf(commander) >= 0;
      app.appendChild(el('h2', { text: 'Command zone' }));
      app.appendChild(el('div', { class: 'zone' }, inPlay ? [el('span', { class: 'muted', text: '(on battlefield / in another zone)' })] : [cardView(commander, 'command')]));
      if (picked && picked[1] === 'command') app.appendChild(actions());
    }
    [['Hand', game.hand, 'hand'], ['Battlefield', game.battlefield, 'battlefield'], ['Graveyard', game.graveyard, 'graveyard']].forEach(function (z) {
      app.appendChild(el('h2', { text: z[0] + ' (' + z[1].length + ')' }));
      app.appendChild(el('div', { class: 'zone' }, z[1].map(function (i) { return cardView(i, z[2]); })));
      if (picked && picked[1] === z[2]) app.appendChild(actions());
    });
    app.appendChild(el('p', { class: 'muted', text: game.log.slice(-3).join(' · ') }));
    showOdds();
  }

  // ------------------------------------------------------------------ odds
  function showOdds() {
    var pop = population().map(function (i) { return cards[i]; });
    var ms = PT.matchers();
    var named = Array.from(new Set(pop.map(function (c) { return c.name; }).filter(Boolean))).sort();
    named.forEach(function (n) { ms.push(['Card: ' + n, function (c) { return c.name === n; }]); });
    var sel = el('select', { onchange: function () { oddsWhat = sel.value; show(); } });
    var flags = null;
    ms.forEach(function (m) {
      var f = pop.map(function (c) { return !!m[1](c); });
      var n = f.filter(Boolean).length;
      if (n || m[0] === 'Lands' || m[0] === 'Creatures') {
        sel.appendChild(el('option', { value: m[0], selected: m[0] === oddsWhat ? 'selected' : null }, [m[0] + '  (' + n + ')']));
        if (m[0] === oddsWhat) flags = f;
      }
    });
    if (!flags) { oddsWhat = 'Lands'; flags = pop.map(function (c) { return PT.cardTypes(c).indexOf('land') >= 0; }); }
    var k = el('input', { type: 'number', min: '1', max: '20', value: String(oddsAtLeast), style: 'width:70px' });
    k.addEventListener('change', function () { oddsAtLeast = Math.max(1, parseInt(k.value, 10) || 1); show(); });
    var have = flags.filter(Boolean).length;
    var odds = PT.byTurn(pop.length, have, oddsAtLeast, 10, onPlay);
    app.appendChild(el('h2', { text: 'The odds' }));
    app.appendChild(el('div', { class: 'row' }, [el('div', { class: 'grow' }, [sel]), 'at least', k]));
    var head = el('tr', {}, [el('th', { text: 'Turn' })]), row = el('tr', {}, [el('th', { text: '%' })]);
    odds.forEach(function (p, t) { head.appendChild(el('th', { text: String(t + 1) })); row.appendChild(el('td', { text: Math.round(p * 100) + '' })); });
    app.appendChild(el('div', { style: 'overflow-x:auto' }, [el('table', {}, [head, row])]));
    var sim = PT.simulate(flags);
    app.appendChild(el('p', { class: 'muted', text: 'In 10,000 opening hands: ' + sim.average + ' on average; 2 to 5 of them in ' + sim.keepable + '% of hands.' }));
  }

  start();
})();
