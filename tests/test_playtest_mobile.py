"""Playtest's phone page (addons/playtest/mobile) plays as the PC's game.py:
mobile/game.js against game.py – the moves (with the same order of cards),
the mulligan, the odds and what's counted. Needs MSE Studio's source beside
this repository (game.py uses its deck_stats) and node; skipped without them.

    python -m pytest tests/test_playtest_mobile.py
"""
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent.parent
SRC = Path(os.environ.get("MSE_STUDIO_SRC") or HERE.parent / "MSE")
if not (SRC / "mse_studio").is_dir():
    pytest.skip("MSE Studio's source isn't next to this repository", allow_module_level=True)
sys.path.insert(0, str(SRC))
NODE = shutil.which("node")
if NODE is None:
    pytest.skip("needs node", allow_module_level=True)
MOBILE = HERE / "addons" / "playtest" / "mobile"

import importlib.util  # noqa: E402

spec = importlib.util.spec_from_file_location("playtest_game_for_mobile_test", HERE / "addons" / "playtest" / "game.py")
game = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = game
spec.loader.exec_module(game)


def js(script, data=None):
    code = f"const PT = require({json.dumps(str(MOBILE / 'game.js'))}); const data = {json.dumps(data)};\n{script}"
    return json.loads(subprocess.run([NODE, "-e", code], capture_output=True, text=True, check=True).stdout)


MOVES = [("mulligan",), ("bottom", "h0"), ("mulligan",), ("bottom", "h1"), ("bottom", "h0"), ("next_turn", True),
         ("play", "h0"), ("play", "h1"), ("tap", "b0"), ("next_turn", True), ("discard", "h0"), ("discard", "b1"),
         ("to_hand", "g0"), ("to_top", "h0"), ("to_library_bottom", "h0"), ("draw", 3), ("next_turn", False),
         ("tap", "b0")]


def state(g):
    return {"library": list(g.library), "hand": list(g.hand), "battlefield": list(g.battlefield),
            "graveyard": list(g.graveyard), "tapped": sorted(g.tapped), "turn": g.turn,
            "mulligans": g.mulligans, "to_bottom": g.to_bottom, "log": list(g.log)}


def test_a_game_moves_as_on_the_pc():
    """No shuffling on either side (the same order), then the same moves."""
    deck = list(range(40))
    g = game.Game(deck, commander=5)
    g.rng.shuffle = lambda x: None
    g.new_game()
    want = [state(g)]
    for m in MOVES:
        args = m[1:]
        if args and isinstance(args[0], str):
            zone = {"h": g.hand, "b": g.battlefield, "g": g.graveyard}[args[0][0]]
            args = (zone[int(args[0][1:])],) if len(zone) > int(args[0][1:]) else None
            if args is None:
                want.append(state(g))
                continue
        getattr(g, m[0])(*args)
        want.append(state(g))
    got = js("""
const g = new PT.Game([...Array(40).keys()], {commander: 5, shuffle: () => {}});
const st = g => ({library: g.library, hand: g.hand, battlefield: g.battlefield, graveyard: g.graveyard,
  tapped: [...g.tapped].sort((a, b) => a - b), turn: g.turn, mulligans: g.mulligans, to_bottom: g.to_bottom, log: g.log});
const out = [JSON.parse(JSON.stringify(st(g)))];
for (const m of data) {
  let args = m.slice(1);
  if (args.length && typeof args[0] === 'string') {
    const zone = {h: g.hand, b: g.battlefield, g: g.graveyard}[args[0][0]], n = +args[0].slice(1);
    if (zone.length <= n) { out.push(JSON.parse(JSON.stringify(st(g)))); continue; }
    args = [zone[n]];
  }
  g[m[0]](...args);
  out.push(JSON.parse(JSON.stringify(st(g))));
}
console.log(JSON.stringify(out));""", [list(m) for m in MOVES])
    assert got == want


def test_the_odds_and_the_opening_hands():
    cases = [(99, 37, 3), (99, 10, 1), (60, 24, 4), (40, 17, 2), (7, 7, 7), (99, 0, 1), (99, 37, 0)]
    want = [[game.by_turn(p, s, k, 10, on) for p, s, k in cases] for on in (True, False)]
    got = js("console.log(JSON.stringify([true, false].map(on => data.map(([p, s, k]) => PT.byTurn(p, s, k, 10, on)))))",
             cases)
    for a, b in zip(sum(got, []), sum(want, [])):
        assert a == pytest.approx(b, abs=1e-9)
    assert js("console.log(JSON.stringify([PT.cardsSeen(1), PT.cardsSeen(3, false)]))") == \
        [game.cards_seen(1), game.cards_seen(3, False)]
    # simulated hands: a different random, the same picture
    flags = [i < 37 for i in range(99)]
    py = game.simulate(flags, trials=20000)
    sim = js("console.log(JSON.stringify(PT.simulate(data, 20000)))", flags)
    assert sim["average"] == pytest.approx(py["average"], abs=0.05)
    assert sim["keepable"] == pytest.approx(py["keepable"], abs=1.5)
    assert js("console.log(JSON.stringify(PT.simulate([true, false])))") == game.simulate([True, False])


def test_what_is_counted_is_the_pcs():
    from mse_studio.core import deck_stats

    class Card:
        def __init__(self, d):
            self.d = d
            self.name = d["name"]

        def raw(self, f):
            return self.d.get(f, "")

    rows = [{"name": "Forest", "super_type": "Basic Land", "sub_type": "Forest"},
            {"name": "Sol Ring", "super_type": "Artifact", "rule_text": "{T}: Add {C}{C}."},
            {"name": "Elf", "super_type": "Creature", "sub_type": "Elf Druid", "rule_text": "{T}: Add one mana of any color."},
            {"name": "Bolt", "super_type": "Instant", "rule_text": "Deal 3 damage."},
            {"name": "Queen", "super_type": "Legendary Creature", "rule_text": "Flying"},
            {"name": "Guide", "super_type": "Enchantment", "rule_text": "This can be your commander."},
            {"name": "Spirit", "super_type": "Token Creature"}]
    want = [{"types": deck_stats.card_types(Card(r)), "produces": sorted(deck_stats.produces(Card(r))),
             "token": deck_stats.is_token(Card(r)), "commander": deck_stats.can_be_commander(Card(r))} for r in rows]
    got = js("console.log(JSON.stringify(data.map(c => ({types: PT.cardTypes(c), produces: [...PT.produces(c)].sort(),"
             " token: PT.isToken(c), commander: PT.canBeCommander(c)}))))", rows)
    assert got == want
    labels = js("console.log(JSON.stringify(PT.matchers().map(m => m[0])))")
    assert labels[:8] == ["Lands", "Mana sources (lands + rocks/dorks)", "Creatures", "Instants", "Sorcerys",
                          "Artifacts", "Enchantments", "Planeswalkers"]
