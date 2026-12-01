// Playtest on the phone without the page: game.py in JavaScript – one game
// (opening hands, the London mulligan with multiplayer's free first one,
// draws, turns, zones, life and poison), the odds of having what you need by
// a turn, opening-hand simulation, and what to count (lands, mana sources,
// card types, roles). Works in the page and under node (the tests compare it
// with game.py).
(function (root) {
  'use strict';
  var HAND = 7;
  var R = typeof PLAYTEST_ROLES !== 'undefined' ? PLAYTEST_ROLES : require('./roles.js');
  var COLORS = 'WUBRG';
  var TYPES = ['creature', 'instant', 'sorcery', 'artifact', 'enchantment', 'planeswalker', 'battle', 'land'];
  var BASIC_TYPES = { plains: 'W', island: 'U', swamp: 'B', mountain: 'R', forest: 'G' };

  // a seeded random (mulberry32): the same seed, the same shuffles
  function rng(seed) {
    var a = (seed === undefined || seed === null ? Math.floor(Math.random() * 4294967296) : seed) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffler(random) {
    return function (list) {
      for (var i = list.length - 1; i > 0; i--) {
        var j = Math.floor(random() * (i + 1));
        var t = list[i]; list[i] = list[j]; list[j] = t;
      }
    };
  }

  // One game. Cards are indices into the deck's card list.
  function Game(deck, opts) {
    opts = opts || {};
    this.deck = deck.slice();
    this.commander = opts.commander === undefined ? null : opts.commander;
    this.free_mulligan = opts.free_mulligan === undefined ? true : opts.free_mulligan;
    this.shuffle = opts.shuffle || shuffler(rng(opts.seed));
    this.new_game();
  }
  Game.prototype.new_game = function () {
    var cmd = this.commander;
    this.library = this.deck.filter(function (i) { return i !== cmd; });
    this.shuffle(this.library);
    this.hand = []; this.battlefield = []; this.graveyard = [];
    this.tapped = new Set(); this.life = 40; this.poison = 0;
    this.turn = 0; this.mulligans = 0; this.to_bottom = 0;
    this.log = ['New game – shuffled'];
    this.draw(HAND);
  };
  Game.prototype.draw = function (n) {
    var got = this.library.splice(0, n === undefined ? 1 : n);
    this.hand = this.hand.concat(got);
    return got;
  };
  Game.prototype.mulligan = function () {
    this.library = this.library.concat(this.hand);
    this.hand = [];
    this.shuffle(this.library);
    this.mulligans += 1;
    this.draw(HAND);
    this.to_bottom = Math.min(this.mulligans - (this.free_mulligan ? 1 : 0), this.hand.length);
    this.log.push('Mulligan ' + this.mulligans + ' – put ' + this.to_bottom + ' on the bottom');
  };
  function take(list, card) { var i = list.indexOf(card); if (i >= 0) list.splice(i, 1); return i >= 0; }
  Game.prototype.bottom = function (card) {
    if (this.hand.indexOf(card) >= 0 && this.to_bottom > 0) { take(this.hand, card); this.library.push(card); this.to_bottom -= 1; }
  };
  Game.prototype.to_top = function (card) { if (take(this.hand, card)) this.library.unshift(card); };
  Game.prototype.to_library_bottom = function (card) { if (take(this.hand, card)) this.library.push(card); };
  Game.prototype.discard = function (card) {
    this.tapped.delete(card);
    if (take(this.hand, card) || take(this.battlefield, card)) this.graveyard.push(card);
  };
  Game.prototype.to_hand = function (card) {
    this.tapped.delete(card);
    if (take(this.battlefield, card) || take(this.graveyard, card)) this.hand.push(card);
  };
  Game.prototype.tap = function (card) {
    if (this.battlefield.indexOf(card) >= 0) { if (this.tapped.has(card)) this.tapped.delete(card); else this.tapped.add(card); }
  };
  Game.prototype.next_turn = function (onPlay) {
    if (onPlay === undefined) onPlay = true;
    this.turn += 1;
    this.tapped.clear();
    if (!(onPlay && this.turn === 1)) this.draw(1);
    this.log.push('Turn ' + this.turn);
  };
  Game.prototype.play = function (card) { if (take(this.hand, card)) this.battlefield.push(card); };

  // ------------------------------------------------------------------ odds
  // log of n choose k (exact enough: the result is rounded for people)
  function lnComb(n, k) {
    if (k < 0 || k > n) return -Infinity;
    var s = 0;
    for (var i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
    return s;
  }
  function atLeast(population, successes, draws, k) {
    draws = Math.max(0, Math.min(draws, population));
    if (k <= 0) return 1.0;
    var total = lnComb(population, draws);
    if (total === -Infinity) return 0.0;
    var miss = 0;
    for (var i = 0; i < Math.min(k, successes + 1); i++) {
      if (draws - i < 0) continue;
      var t = lnComb(successes, i) + lnComb(population - successes, draws - i);
      if (t !== -Infinity) miss += Math.exp(t - total);
    }
    return Math.max(0, Math.min(1, 1 - miss));
  }
  function cardsSeen(turn, onPlay) { return HAND + Math.max(0, turn - (onPlay === false ? 0 : 1)); }
  function byTurn(population, successes, k, turns, onPlay) {
    var out = [];
    for (var t = 1; t <= (turns || 10); t++) out.push(atLeast(population, successes, cardsSeen(t, onPlay), k));
    return out;
  }
  function simulate(flags, trials, seed) {
    trials = trials || 10000;
    var random = rng(seed === undefined ? 1 : seed);
    var counts = [0, 0, 0, 0, 0, 0, 0, 0];
    if (flags.length < HAND) return { counts: counts, average: 0, keepable: 0 };
    var idx = flags.map(function (_, i) { return i; });
    for (var n = 0; n < trials; n++) {
      // a partial shuffle: the first seven are a random hand
      for (var i = 0; i < HAND; i++) {
        var j = i + Math.floor(random() * (idx.length - i));
        var t = idx[i]; idx[i] = idx[j]; idx[j] = t;
      }
      var c = 0;
      for (i = 0; i < HAND; i++) if (flags[idx[i]]) c++;
      counts[c]++;
    }
    var avg = counts.reduce(function (a, v, i) { return a + i * v; }, 0) / trials;
    var keep = (counts[2] + counts[3] + counts[4] + counts[5]) / trials;
    return { counts: counts, average: Math.round(avg * 100) / 100, keepable: Math.round(keep * 1000) / 10 };
  }

  // ------------------------------------------------------------- what to count
  // a card: {name, super_type, sub_type, rule_text, roles}
  function cardTypes(c) {
    var sup = String(c.super_type || '').toLowerCase();
    return TYPES.filter(function (t) { return sup.indexOf(t) >= 0; });
  }
  function produces(c) {
    var text = String(c.rule_text || '').toLowerCase(), sub = String(c.sub_type || '').toLowerCase();
    var out = new Set();
    Object.keys(BASIC_TYPES).forEach(function (k) { if (sub.indexOf(k) >= 0) out.add(BASIC_TYPES[k]); });
    var rx = /add\b([^.]*)/g, m;
    while ((m = rx.exec(text)) !== null) {
      var part = m[1];
      if (part.indexOf('any color') >= 0 || part.indexOf('any one color') >= 0 || part.indexOf('any type') >= 0) COLORS.split('').forEach(function (x) { out.add(x); });
      COLORS.split('').forEach(function (x) { if (part.indexOf('{' + x.toLowerCase() + '}') >= 0) out.add(x); });
      if (part.indexOf('{c}') >= 0) out.add('C');
    }
    if (text.indexOf("commander's color identity") >= 0) COLORS.split('').forEach(function (x) { out.add(x); });
    return out;
  }
  function isToken(c) { return String(c.super_type || '').toLowerCase().indexOf('token') >= 0; }
  function canBeCommander(c) {
    var sup = String(c.super_type || '').toLowerCase();
    return (sup.indexOf('legendary') >= 0 && sup.indexOf('creature') >= 0) ||
      String(c.rule_text || '').toLowerCase().indexOf('can be your commander') >= 0;
  }

  // [[label, test(card)]], in the PC's order
  function matchers() {
    var out = [['Lands', function (c) { return cardTypes(c).indexOf('land') >= 0; }],
      ['Mana sources (lands + rocks/dorks)', function (c) { return produces(c).size > 0; }]];
    ['creature', 'instant', 'sorcery', 'artifact', 'enchantment', 'planeswalker'].forEach(function (t) {
      out.push([t[0].toUpperCase() + t.slice(1) + 's', function (c) { return cardTypes(c).indexOf(t) >= 0; }]);
    });
    R.ROLES.forEach(function (r) {
      out.push(['Role: ' + R.LABELS[r], function (c) { return (c.roles || []).indexOf(r) >= 0; }]);
    });
    return out;
  }

  var api = { HAND: HAND, Game: Game, rng: rng, shuffler: shuffler, atLeast: atLeast, cardsSeen: cardsSeen, byTurn: byTurn,
    simulate: simulate, cardTypes: cardTypes, produces: produces, isToken: isToken, canBeCommander: canBeCommander, matchers: matchers };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Playtest = api;
})(this);
