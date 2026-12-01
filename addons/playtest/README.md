# Quick playtest

Goldfish a deck – yours, or one on the Decklists page:

- **New game** deals an opening hand; **Mulligan** (the first one is free in
  multiplayer Commander, a tick box), keep, then **Next turn** draws.
- Double-click a card in your hand to play it, on the battlefield to tap it;
  right-click for more (to the graveyard, back to the hand…). Life and poison
  counters.
- Your own cards show as MSE draws them (drawn in the background when they
  aren't exported yet), real cards with their real pictures; hover a card to
  see it big.
- **Odds**: the chance of having at least *k* of a kind of card (lands, ramp,
  draw…) by a given turn, and a quick simulation of how many you'll usually
  have.
- **Decklists → Quick playtest** plays an imported decklist here.

**On the phone** (MSE Studio Mobile 0.4.0-beta.13 or newer, 1.0.3): the same game on the deck you
have open – hands, mulligans, turns, tapping, life and poison – and the same odds. Your cards show as
drawn when the phone has their pictures (0.4.0-beta.14), real cards as text. `mobile/game.js` is
`game.py` in JavaScript; `tests/test_playtest_mobile.py` keeps them the same.

Until MSE Studio 0.25 this page came with the app; now it's here so it's only
there for people who want it. Without it, MSE Studio offers to get it when you
press Quick playtest on the Decklists page.

Needs MSE Studio 0.25.0 or newer.

## Network

Only the pictures of real cards that aren't downloaded yet (from Scryfall, the
same pictures MSE Studio shows elsewhere).

## 1.0.3

A page for the phone (MSE Studio Mobile): the same game and odds.

## 1.0.2

Called *Quick playtest* now: a quick goldfish of opening hands, turns and odds.
