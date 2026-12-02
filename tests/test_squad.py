import copy
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from island.storage import Store
from island.engine import Engine
from island.models import RuleError
from island import service
from island.ai import simulate, STRATEGIES


class SquadTests(unittest.TestCase):
    def setUp(self):
        self.store = Store(":memory:")
        self.e = Engine.new(self.store.world("coast"), self.store.get("decks", "squad_starter"), 7)

    def tearDown(self):
        self.store.close()

    def own(self):
        return [u for u in self.e.state["units"] if u["side"] == "player"]

    def arrange(self, u, hand):
        pool = u["draw"] + u["hand"] + u["discard"]
        for cid in hand:
            pool.remove(cid)
        u.update(hand=hand, draw=pool, discard=[])

    def test_each_unit_has_independent_fifteen_cards_and_five_hand(self):
        self.assertEqual(len(self.own()), 4)
        expected = Counter({"strike": 7, "heavy": 2, "guard": 3, "mend": 2, "focus": 1})
        for u in self.own():
            self.assertEqual((u["ap"], len(u["hand"]), len(u["draw"]), len(u["discard"]), u["moved"]), (3, 5, 10, 0, False))
            self.assertEqual(Counter(u["hand"] + u["draw"]), expected)
        self.assertNotEqual(self.own()[0]["hand"], self.own()[1]["hand"])

    def test_free_move_and_multiple_cards_are_independent(self):
        u, v = self.own()[:2]
        self.arrange(u, ["guard", "guard", "guard"])
        other = copy.deepcopy(v)
        pos = self.e.options()["units"][u["id"]]["moves"][0]["pos"]
        self.e.apply({"action": "move", "unit": u["id"], "pos": pos})
        self.assertEqual(u["ap"], 3)
        for _ in range(3):
            self.e.apply({"action": "play", "unit": u["id"], "card": 0})
        self.assertEqual((u["ap"], u["block"], u["moved"], u["acted"]), (0, 12, True, False))
        self.assertEqual(v, other)
        before = copy.deepcopy(self.e.state)
        with self.assertRaises(RuleError):
            self.e.apply({"action": "move", "unit": u["id"], "pos": [2, 1]})
        self.assertEqual(self.e.state, before)

    def test_turn_discards_all_hands_and_resets_each_unit(self):
        original = {u["id"]: Counter(u["hand"]) for u in self.own()}
        self.own()[0]["ap"] = 0
        self.own()[0]["moved"] = True
        self.own()[0]["block"] = 4
        self.e.apply({"action": "end", "enemy_strategy": "guard"})
        for u in self.own():
            self.assertEqual((u["ap"], u["moved"], u["block"], len(u["hand"])), (3, False, 0, 5))
            self.assertEqual(Counter(u["discard"]), original[u["id"]])
        self.assertEqual(len([ev for ev in self.e.events if ev["action"] == "discard"]), 4)

    def test_recycle_entire_discard_and_continue_same_draw_without_fatigue(self):
        for _ in range(3):
            self.e.apply({"action": "end", "enemy_strategy": "guard"})
        for u in self.own():
            self.assertEqual((len(u["hand"]), len(u["draw"]), len(u["discard"])), (5, 10, 0))
        self.assertEqual(self.e.state["base_hp"], 20)
        self.assertEqual(len([ev for ev in self.e.events if ev["action"] == "reshuffle"]), 4)
        self.assertFalse(any(ev["action"] == "fatigue" for ev in self.e.events))

    def test_draw_crosses_deck_boundary_and_stays_owned(self):
        u, other = self.own()[:2]
        before = copy.deepcopy(other)
        u.update(draw=["strike"], discard=["guard", "mend", "heavy"], hand=[])
        self.e.draw_cards(u, 5)
        self.assertEqual(Counter(u["hand"]), Counter(["strike", "guard", "mend", "heavy"]))
        self.assertEqual((u["draw"], u["discard"]), ([], []))
        self.assertEqual(other, before)

    def test_invalid_target_and_insufficient_cost_roll_back_everything(self):
        u = self.own()[0]
        self.arrange(u, ["heavy"])
        before = (copy.deepcopy(self.e.state), copy.deepcopy(self.e.events))
        with self.assertRaises(RuleError):
            self.e.apply({"action": "play", "unit": u["id"], "card": 0, "target": u["id"]})
        self.assertEqual((self.e.state, self.e.events), before)
        u = self.own()[0]
        u["ap"] = 1
        before = copy.deepcopy(self.e.state)
        with self.assertRaises(RuleError):
            self.e.apply({"action": "play", "unit": u["id"], "card": 0, "target": "base"})
        self.assertEqual(self.e.state, before)

    def test_cards_strike_heal_block_and_draw(self):
        u = next(u for u in self.own() if u["troop"] == "lancer")
        self.arrange(u, ["strike", "mend", "focus"])
        enemy = next(v for v in self.e.state["units"] if v["side"] == "enemy")
        enemy["pos"], enemy["hp"] = [2, 1], 8
        u["pos"] = [1, 1]
        self.e.apply({"action": "play", "unit": u["id"], "card": 0, "target": enemy["id"]})
        self.assertEqual(enemy["hp"], 2)  # lancer counters cavalry
        u["hp"] -= 3
        self.e.apply({"action": "play", "unit": u["id"], "card": 0, "target": u["id"]})
        self.assertEqual(u["hp"], u["max_hp"])
        self.e.apply({"action": "play", "unit": u["id"], "card": 0})
        self.assertEqual((u["ap"], len(u["hand"])), (0, 2))
        u["block"] = 4
        self.e.state["side"] = "enemy"
        hp = u["hp"]
        self.e.execute({"action": "attack", "unit": enemy["id"], "target": u["id"]}, "enemy")
        self.assertEqual(u["hp"], hp)
        self.assertEqual(u["block"], 3)  # reverse counter halves 2 to 1

    def test_no_direct_actions_or_shared_resources(self):
        for action in ("attack", "skill", "summon", "upgrade", "draw"):
            with self.assertRaises(RuleError):
                self.e.apply({"action": action})
        self.assertEqual((self.e.state["ap"], self.e.state["hand"], self.e.state["draw"]), (0, [], []))

    def test_death_removes_deck_without_polluting_shared_discard(self):
        u = self.own()[0]
        u["hp"] = 0
        self.e.kill(u)
        self.assertNotIn(u, self.e.state["units"])
        self.assertEqual(self.e.state["discard"], [])

    def test_save_load_replay_and_export_import(self):
        b = service.start(self.store)
        for _ in range(3):
            b = service.act(self.store, b["id"], {"action": "end", "enemy_strategy": "guard"}, b["revision"])
        replay = service.replay(self.store, b["id"])
        self.assertEqual(replay["state"], b["state"])
        self.assertEqual(replay["events"], b["events"])
        target = Store(":memory:")
        try:
            target.import_data(self.store.export_data())
            self.assertEqual(target.load_battle(b["id"])["state"], b["state"])
        finally:
            target.close()

    def test_squad_validation_and_referenced_cards_cannot_be_deleted(self):
        for kind, id_ in (("tactics", "strike"), ("cards", "lancer1")):
            with self.assertRaises(RuleError):
                self.store.delete(kind, id_)
            self.assertEqual(self.store.get(kind, id_)["id"], id_)
        d = self.store.get("decks", "squad_starter")
        d["units"][0]["cards"][0]["count"] -= 1
        with self.assertRaises(RuleError):
            self.store.put("decks", d)
        c = self.store.get("tactics", "strike")
        c["troop"] = "archer"
        with self.assertRaises(RuleError):
            self.store.put("tactics", c)
        self.assertEqual(self.store.get("tactics", "strike")["troop"], "any")

    def test_seed_determinism_and_ai_completes(self):
        again = Engine.new(self.store.world("coast"), self.store.get("decks", "squad_starter"), 7)
        self.assertEqual(self.e.state, again.state)
        first = simulate(self.store, games=4, seed=9)
        self.assertEqual(first, simulate(self.store, games=4, seed=9))
        self.assertTrue(all(r["status"] != "active" for r in first["results"]))

    def test_ai_yields_turn_when_free_draw_cards_form_a_cycle(self):
        card = {"id": "free_draw", "name": "免费整备", "kind": "draw", "cost": 0, "power": 2, "range": 0}
        self.store.put("tactics", card)
        deck = {"id": "draw_squad", "name": "抽牌编队", "config": {"size": 15, "rules_version": 2},
                "cards": [], "units": [{"unit_id": "lancer1", "cards": [{"card_id": "free_draw", "count": 15}]}]}
        e = Engine.new(self.store.world("coast"), deck)
        u = next(u for u in e.state["units"] if u["side"] == "player")
        for _ in range(64):
            e.apply({"action": "play", "unit": u["id"], "card": 0})
        self.assertEqual(STRATEGIES["aggressive"].player_action(e), {"action": "end"})
        self.assertEqual(len(u["draw"]) + len(u["hand"]) + len(u["discard"]), 15)

    def test_version_two_database_migrates_without_changing_old_battle(self):
        with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent.parent / "data") as tmp:
            path = Path(tmp) / "old.db"
            store = Store(path)
            b = service.start(store, deck="starter")
            with store.db:
                store.db.execute("DELETE FROM decks WHERE id='squad_starter'")
                store.db.execute("DELETE FROM tactics")
                store.db.execute("PRAGMA user_version=2")
            store.close()
            store = Store(path)
            try:
                self.assertEqual(store.db.execute("PRAGMA user_version").fetchone()[0], 3)
                self.assertEqual(store.load_battle(b["id"])["state"], b["state"])
                self.assertTrue(service.replay(store, b["id"])["verified"])
                self.assertEqual(len(store.get("decks", "squad_starter")["units"]), 4)
            finally:
                store.close()


if __name__ == "__main__":
    unittest.main()
