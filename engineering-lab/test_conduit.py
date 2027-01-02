"""Synthetic dimensions and limits, not a product or code table."""
import unittest
from collision import plan_clear
from model import Node, Segment
from conduit import Run, size_plan


class ConduitTests(unittest.TestCase):
    def setUp(self):
        nodes = [Node("D", (0, 0, 0)), Node("J", (0, 0, 2)),
                 Node("A", (1, 0, 2)), Node("B", (0, 1, 2))]
        edges = [Segment("D", "J", True), Segment("J", "A", True),
                 Segment("J", "B", True)]
        self.plan = plan_clear(nodes, edges, "D", ["A", "B"], [])
        self.runs = {"A": Run("C1", "G", {"a": 3}),
                     "B": Run("C2", "G", {"b": 4})}
        self.catalog = {"large": 10, "small": 8}

    def size(self, limit=25, **kwargs):
        return size_plan(self.plan, self.runs, self.catalog, limit, **kwargs)

    def trunk(self, **kwargs):
        return next(p for p in self.size(**kwargs)["pipes"]
                    if p["segment"] == ("D", "J"))

    def test_shared_exact_boundary(self):
        result = self.size(sharing_allowed=True)
        a, b, trunk = result["pipes"]
        self.assertEqual([a["product"], b["product"], trunk["product"]],
                         ["small", "small", "large"])
        self.assertEqual(trunk["fill_pct"], 25)
        self.assertIn("DERATING_UNVERIFIED", trunk["blockers"])
        self.assertFalse(result["approved"])

    def test_no_rounding_up(self):
        self.assertEqual(self.trunk(limit=24.999999, sharing_allowed=True)["status"], "NO_FIT")

    def test_missing_permission(self):
        for flag in (None, False, "true"):
            row = self.trunk(sharing_allowed=flag)
            self.assertIsNone(row["product"])
            self.assertIn("SHARING_UNVERIFIED", row["blockers"])

    def test_distinct_pipes(self):
        self.runs["B"] = Run("C2", "H", {"b": 4})
        self.assertEqual(len(self.size()["pipes"]), 4)

    def test_shared_wire_once(self):
        self.runs["B"] = self.runs["A"]
        self.assertEqual(self.trunk()["wire_count"], 1)

    def test_conflicting_id(self):
        self.runs["B"] = Run("C1", "G", {"a": 4})
        with self.assertRaises(ValueError):
            self.size()

    def test_undersized_lock(self):
        locks = {("D", "J", "G"): "small"}
        row = self.trunk(locks=locks, sharing_allowed=True)
        self.assertEqual(row["status"], "LOCK_CONFLICT")
        self.assertEqual(row["locked"], "small")
        self.assertIsNone(row["product"])

    def test_larger_lock(self):
        self.runs["B"] = self.runs["A"]
        self.assertEqual(self.trunk(locks={("D", "J", "G"): "large"})["product"], "large")

    def test_orphan_lock(self):
        with self.assertRaises(ValueError):
            self.size(locks={("D", "X", "G"): "small"})

    def test_missing_terminal(self):
        del self.runs["B"]
        with self.assertRaises(ValueError):
            self.size()

    def test_bad_measurements(self):
        for x in (0, -1, None, True, float("inf"), float("nan")):
            with self.assertRaises(ValueError):
                self.size(limit=x)
            with self.assertRaises(ValueError):
                size_plan(self.plan, self.runs, {"bad": x}, 25)
            with self.assertRaises(ValueError):
                size_plan(self.plan, dict(self.runs, A=Run("C1", "G", {"a": x})),
                          self.catalog, 25)

    def test_pair_too_wide_despite_area(self):
        self.catalog = {"test": 6}
        self.assertEqual(self.trunk(limit=80, sharing_allowed=True)["status"], "NO_FIT")

    def test_inconsistent_geometry(self):
        self.plan["segments"].pop()
        with self.assertRaises(ValueError):
            self.size()


if __name__ == "__main__":
    unittest.main()
