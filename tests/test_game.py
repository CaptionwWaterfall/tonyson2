import copy
import json
import tempfile
import unittest
from pathlib import Path
from island.storage import Store, dumps
from island.engine import Engine, COUNTERS, digest
from island.models import RuleError, validate
from island.ai import STRATEGIES, simulate
from island import service


class GameTests(unittest.TestCase):
    def setUp(self):
        self.store = Store(":memory:")
        self.e = Engine.new(self.store.world("coast"), self.store.get("decks", "starter"), 7)

    def tearDown(self):
        self.store.close()

    def player(self, troop="lancer", pos=None):
        return self.e.add_unit(self.e.state["world"]["cards"][troop+"1"], pos or [1,2], "player")

    def enemy(self, troop="cavalry", pos=None):
        return self.e.add_unit(self.e.state["world"]["enemies"]["enemy_"+troop], pos or [2,2], "enemy")

    def assert_atomic(self, command):
        state, events, commands = copy.deepcopy(self.e.state), copy.deepcopy(self.e.events), copy.deepcopy(self.e.commands)
        with self.assertRaises(RuleError):
            self.e.apply(command)
        self.assertEqual(state, self.e.state)
        self.assertEqual(events, self.e.events)
        self.assertEqual(commands, self.e.commands)

    def test_starter_deck_and_ap(self):
        self.assertEqual(sum(c["count"] for c in self.store.get("decks", "starter")["cards"]), 30)
        self.assertEqual(len(self.e.state["draw"])+len(self.e.state["hand"]), 30)
        for _ in range(4):
            self.e.apply({"action":"draw"})
        self.assertEqual(self.e.state["ap"], 0)
        self.assert_atomic({"action":"draw"})
        self.e.apply({"action":"end"})
        self.assertEqual(self.e.state["ap"], 4)
        self.assertEqual(self.e.state["turn"], 2)

    def test_summon_immediate_action_and_once_limit(self):
        self.e.state["hand"] = ["lancer1"]
        self.e.apply({"action":"summon","card":0,"pos":[1,2]})
        u = self.e.state["units"][-1]
        self.e.apply({"action":"move","unit":u["id"],"pos":[2,2]})
        self.assertTrue(u["acted"])
        self.assertEqual(self.e.state["ap"], 3)
        self.assert_atomic({"action":"move","unit":u["id"],"pos":[3,2]})

    def test_upgrade_full_health_and_preserves_acted(self):
        u = self.player()
        u["hp"], u["acted"] = 1, True
        self.e.state["hand"] = ["lancer2"]
        self.e.apply({"action":"upgrade","card":0,"unit":u["id"]})
        self.assertEqual(u["hp"], 14)
        self.assertTrue(u["acted"])
        self.assertEqual(u["stack"], ["lancer1","lancer2"])
        self.assertEqual(self.e.state["ap"], 3)

    def test_upgrade_validation(self):
        u = self.player()
        self.e.state["hand"] = ["archer2"]
        self.assert_atomic({"action":"upgrade","card":0,"unit":u["id"]})
        self.e.state["hand"] = ["lancer1"]
        self.assert_atomic({"action":"upgrade","card":0,"unit":u["id"]})
        self.e.state["hand"] = ["lancer2"]
        enemy = self.enemy("lancer")
        self.assert_atomic({"action":"upgrade","card":0,"unit":enemy["id"]})

    def test_invalid_summon_and_parameters(self):
        self.e.state["hand"] = ["lancer2", "lancer1"]
        self.assert_atomic({"action":"summon","card":0,"pos":[1,2]})
        self.assert_atomic({"action":"summon","card":1,"pos":[5,2]})
        self.assert_atomic({"action":"summon","card":-1,"pos":[1,2]})
        self.assert_atomic({"action":"summon","card":1,"pos":[999,2]})
        self.assert_atomic({"action":"summon","card":True,"pos":[1,2]})
        self.assert_atomic({"action":"move"})
        self.player()
        self.assert_atomic({"action":"summon","card":1,"pos":[1,2]})

    def test_counter_chain_and_floor(self):
        for attack_troop, defend_troop in COUNTERS.items():
            for reverse, expected in ((False, 6), (True, 1)):
                with self.subTest(troop=attack_troop, reverse=reverse):
                    self.e = Engine.new(self.store.world("coast"), self.store.get("decks","starter"), 7)
                    self.e.config["flying_miss"] = 0
                    a, b = (defend_troop, attack_troop) if reverse else (attack_troop, defend_troop)
                    u, v = self.player(a, [1,1]), self.enemy(b, [2,1])
                    hp = v["hp"]
                    self.e.apply({"action":"attack","unit":u["id"],"target":v["id"]})
                    self.assertEqual(hp-v["hp"], expected)

    def test_flying_miss_boundary_and_rng(self):
        self.e.config["flying_miss"] = 1
        u, v = self.player("flying"), self.enemy("lancer")
        hp = v["hp"]
        self.e.apply({"action":"attack","unit":u["id"],"target":v["id"]})
        self.assertEqual(v["hp"], hp)
        self.assertTrue(self.e.events[-1]["random"]["miss"])
        self.assertTrue(u["acted"])
        self.assertIn("before", self.e.events[-1]["random"])

    def test_fatigue_recycles_at_most_five_without_drawing(self):
        self.e.state["draw"] = []
        self.e.state["discard"] = ["lancer1"]*8
        hand = copy.deepcopy(self.e.state["hand"])
        self.e.apply({"action":"draw"})
        self.assertEqual(self.e.state["base_hp"], 19)
        self.assertEqual(len(self.e.state["draw"]), 5)
        self.assertEqual(len(self.e.state["discard"]), 3)
        self.assertEqual(self.e.state["hand"], hand)
        self.assertEqual(len(self.e.events[-1]["random"]["recycled"]), 5)
        self.e.apply({"action":"draw"})
        self.assertEqual(len(self.e.state["hand"]), len(hand)+1)

    def test_fatigue_no_discard_and_defeat(self):
        self.e.state.update(draw=[], discard=[], base_hp=1)
        self.e.apply({"action":"draw"})
        self.assertEqual(self.e.state["status"], "defeat")
        self.assert_atomic({"action":"end"})

    def test_terrain_movement_range_defense_effects(self):
        u = self.player("lancer", [1,4])
        # Forest costs two, cannot also step onto the hill for another two.
        reachable = self.e.reachable(u)
        self.assertEqual(reachable["2,4"]["cost"], 2)
        self.assertNotIn("3,4", reachable)
        v = self.enemy("archer", [2,4])
        before = v["hp"]
        self.e.apply({"action":"attack","unit":u["id"],"target":v["id"]})
        self.assertEqual(before-v["hp"], 2)
        u["pos"], u["acted"] = [3,4], False
        # Configured high ground boosts range and damage.
        u["pos"] = [4,2]
        self.assertEqual(self.e.attack_range(u), 2)
        self.e.state["world"]["cells"]["3,2"]["effects"]["enter_damage"] = 2
        u["pos"] = [2,2]
        hp = u["hp"]
        self.e.apply({"action":"move","unit":u["id"],"pos":[3,2]})
        self.assertEqual(u["hp"], hp-2)

    def test_flying_terrain_passability(self):
        ground = self.player("lancer", [1,5])
        self.assertNotIn("0,5", self.e.reachable(ground))
        ground["troop"] = "flying"
        self.assertIn("0,5", self.e.reachable(ground))

    def test_portal_condition_and_movement(self):
        u = self.player("lancer", [1,5])
        self.assertNotIn("6,5", self.e.reachable(u))
        self.e.state["turn"] = 2
        self.assertEqual(self.e.reachable(u)["6,5"]["cost"], 1)
        self.e.apply({"action":"move","unit":u["id"],"pos":[6,5]})
        self.assertEqual(u["pos"], [6,5])

    def test_skill_and_death_returns_both_cards(self):
        u = self.player()
        u["hp"] -= 4
        self.e.apply({"action":"skill","unit":u["id"],"skill":"mend","target":u["id"]})
        self.assertEqual(u["hp"], u["max_hp"]-1)
        self.assertTrue(u["acted"])
        u["stack"].append("lancer2")
        u["hp"] = 0
        self.e.kill(u)
        self.assertEqual(self.e.state["discard"], ["lancer1","lancer2"])

    def test_future_waves_delay_victory(self):
        self.e.state["units"] = []
        self.e.outcome()
        self.assertEqual(self.e.state["status"], "active")
        self.e.state["spawned"] = [s["id"] for s in self.e.state["world"]["level"]["spawns"]]
        self.e.outcome()
        self.assertEqual(self.e.state["status"], "victory")

    def test_spawn_blocking_then_release(self):
        self.e.state["turn"] = 4
        u = self.player("lancer", [7,1])
        self.e.spawn()
        self.assertNotIn("wings", self.e.state["spawned"])
        self.e.state["units"].remove(u)
        self.e.spawn()
        self.assertIn("wings", self.e.state["spawned"])

    def test_alternative_victory_and_turn_limit(self):
        self.e.config["victory"] = "enemy_base"
        self.e.state["enemy_base_hp"] = 0
        self.e.outcome()
        self.assertEqual(self.e.state["status"], "victory")
        self.e.state["status"] = "active"
        self.e.config["victory"], self.e.state["turn"] = "survive", 11
        self.e.outcome()
        self.assertEqual(self.e.state["status"], "victory")
        self.e.state["status"] = "active"
        self.e.config["victory"], self.e.state["turn"] = "eliminate", 61
        self.e.outcome()
        self.assertEqual(self.e.state["status"], "draw")

    def test_save_load_continue_and_replay(self):
        b = service.start(self.store, deck="starter")
        for _ in range(2):
            b = service.act(self.store, b["id"], {"action":"draw"}, b["revision"])
        b = service.act(self.store, b["id"], {"action":"end"}, b["revision"])
        replay = service.replay(self.store, b["id"])
        self.assertEqual(replay["state"], b["state"])
        self.assertEqual(replay["events"], b["events"])
        self.assertEqual(service.replay(self.store, b["id"], 0)["state"]["turn"], 1)
        broken = self.store.load_battle(b["id"])
        broken["commands"][0]["hash"] = "bad"
        with self.assertRaises(RuleError):
            Engine.replay(broken["initial"], broken["commands"])

    def test_stale_revision_and_invalid_action_leave_db_unchanged(self):
        b = service.start(self.store, deck="starter")
        service.act(self.store, b["id"], {"action":"draw"}, b["revision"])
        before = self.store.load_battle(b["id"])
        with self.assertRaises(RuleError):
            service.act(self.store, b["id"], {"action":"draw"}, b["revision"])
        with self.assertRaises(RuleError):
            service.act(self.store, b["id"], {"action":"move","unit":"bad","pos":[0,0]}, before["revision"])
        self.assertEqual(before, self.store.load_battle(b["id"]))

    def test_content_crud_foreign_keys_and_json_validation(self):
        c = self.store.get("cards","lancer1")
        c["id"], c["name"] = "test", "测试"
        self.store.put("cards",c)
        c["attack"] = 7
        self.store.put("cards",c)
        self.assertEqual(self.store.get("cards","test")["attack"],7)
        self.store.delete("cards","test")
        with self.assertRaises(RuleError):
            self.store.delete("cards","lancer1")
        c["skills"] = [{"kind":"unknown"}]
        with self.assertRaises(RuleError):
            self.store.put("cards",c)
        m = self.store.get("modules","west")
        m["cells"][0]["terrain_id"] = "nonexistent"
        with self.assertRaises(RuleError):
            self.store.put("modules",m)
        self.assertEqual(self.store.get("modules","west")["cells"][0]["terrain_id"],"water")

    def test_import_transaction_and_round_trip_battles(self):
        b = service.start(self.store, deck="starter")
        service.act(self.store,b["id"],{"action":"draw"},b["revision"])
        exported = self.store.export_data()
        target = Store(":memory:")
        try:
            target.import_data(exported)
            imported, original = target.load_battle(b["id"]), self.store.load_battle(b["id"])
            for field in ("initial", "state", "events", "commands"):
                self.assertEqual(imported[field], original[field])
            self.assertEqual(target.get("levels","coast")["layout"],self.store.get("levels","coast")["layout"])
            self.assertEqual(target.get("modules","west")["cells"],self.store.get("modules","west")["cells"])
            self.assertEqual(target.get("decks","starter")["cards"],self.store.get("decks","starter")["cards"])
        finally:
            target.close()
        bad = copy.deepcopy(exported)
        bad["battles"] = []
        bad["content"]["cards"][0]["name"] = "Should rollback"
        next(d for d in bad["content"]["decks"] if d["id"] == "starter")["cards"][0]["count"] = 99
        name = self.store.list("cards")[0]["name"]
        with self.assertRaises(RuleError):
            self.store.import_data(bad)
        self.assertEqual(self.store.list("cards")[0]["name"],name)

    def test_deck_size_and_overlap_validation(self):
        d = self.store.get("decks","starter")
        d["cards"][0]["count"] -= 1
        with self.assertRaises(RuleError):
            self.store.put("decks",d)
        level = self.store.get("levels","coast")
        level["layout"][1]["x"] = 0
        with self.assertRaises(RuleError):
            self.store.put("levels",level)

    def test_complete_ai_battle_replay_and_reproducibility(self):
        while self.e.state["status"] == "active":
            self.e.apply(STRATEGIES["aggressive"].player_action(self.e))
        self.assertEqual(self.e.state["status"],"victory")
        rebuilt = Engine.replay(self.e.initial,self.e.commands)
        self.assertEqual(self.e.state,rebuilt.state)
        self.assertEqual(self.e.events,rebuilt.events)
        a = simulate(self.store,games=3,seed=40)
        self.assertEqual(a,simulate(self.store,games=3,seed=40))
        self.assertTrue(all(r["status"]!="active" for r in a["results"]))

    def test_migration_reopen_persistence(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d)/"test.db"
            s = Store(path)
            b = service.start(s, deck="starter")
            s.close()
            s = Store(path)
            self.assertEqual(s.load_battle(b["id"])["state"],b["state"])
            self.assertEqual(s.db.execute("PRAGMA user_version").fetchone()[0],3)
            s.close()

    def test_sparse_map_void_is_not_a_terrain(self):
        module = self.store.get("modules", "west")
        module["cells"] = [c for c in module["cells"] if (c["x"], c["y"]) != (2, 2)]
        self.store.put("modules", module)
        engine = Engine.new(self.store.world("coast"), self.store.get("decks", "starter"), 7)
        self.assertNotIn("2,2", engine.state["world"]["cells"])
        flying = engine.add_unit(engine.state["world"]["cards"]["flying1"], [1, 2], "player")
        self.assertNotIn("2,2", engine.reachable(flying))
        module["cells"].append({"x": 2, "y": 2, "terrain_id": "white"})
        self.store.put("modules", module)
        self.assertEqual(self.store.world("coast")["cells"]["2,2"]["id"], "white")

    def test_blank_module_and_sparse_json_roundtrip(self):
        blank = {"id": "blank", "name": "新岛", "width": 8, "height": 8, "cells": []}
        self.store.put("modules", blank)
        target = Store(":memory:")
        try:
            target.import_data(self.store.export_data())
            self.assertEqual(target.get("modules", "blank")["cells"], [])
            self.assertTrue(target.get("terrains", "white")["passable"])
        finally:
            target.close()

    def test_invalid_map_batch_rolls_back_and_protects_endpoints(self):
        before = self.store.get("modules", "west")
        module = copy.deepcopy(before)
        module["name"] = "不应保存"
        module["cells"] = [c for c in module["cells"] if (c["x"], c["y"]) != (1, 5)]
        with self.assertRaises(RuleError):
            self.store.save_map({"content": {"modules": [module]}})
        self.assertEqual(self.store.get("modules", "west"), before)
        self.assertEqual(len(self.store.list("connections")), 1)

    def test_visual_map_batch_moves_link_before_erasing_old_endpoint(self):
        module = self.store.get("modules", "west")
        module["cells"] = [c for c in module["cells"] if (c["x"], c["y"]) != (1, 5)]
        link = self.store.get("connections", "tide_gate")
        link["x"] = 2
        self.store.save_map({"content": {"modules": [module], "connections": [link]}})
        self.assertEqual(self.store.get("connections", "tide_gate")["x"], 2)
        self.assertNotIn("1,5", self.store.world("coast")["cells"])

    def test_version_one_upgrades_without_changing_old_content_or_battle(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "legacy.db"
            old = Store(path)
            b = service.start(old, deck="starter")
            module = old.get("modules", "west")
            with old.db:
                old.db.execute("DELETE FROM terrains WHERE id='white'")
                old.db.execute("DELETE FROM schema_migrations WHERE version=2")
                old.db.execute("PRAGMA user_version=1")
            old.close()
            new = Store(path)
            self.assertEqual(new.db.execute("PRAGMA user_version").fetchone()[0], 3)
            self.assertEqual(new.get("modules", "west"), module)
            self.assertEqual(new.load_battle(b["id"])["state"], b["state"])
            self.assertTrue(service.replay(new, b["id"])["verified"])
            new.close()


if __name__ == "__main__":
    unittest.main()
