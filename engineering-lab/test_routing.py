import unittest
from routing import route

class RoutingTests(unittest.TestCase):
    def setUp(self):
        self.edges=[("D","J",4,4),("J","A",2,2),("J","B",2,2),("D","B",5,5)]
    def test_shared(self):
        self.assertEqual(route(self.edges,"D",["A","B"])["unique_length"],8)
    def test_baseline(self):
        self.assertEqual(route(self.edges,"D",["A","B"],1)["unique_length"],11)
    def test_disconnected(self):
        with self.assertRaises(ValueError):
            route(self.edges,"D",["X"])
    def test_invalid_length(self):
        with self.assertRaises(ValueError):
            route([("D","A",-1,1)],"D",["A"])
    def test_duplicate(self):
        with self.assertRaises(ValueError):
            route(self.edges+[("J","D",4,4)],"D",["A"])
    def test_determinism(self):
        self.assertEqual(route(self.edges,"D",["A","B"]),route(self.edges,"D",["B","A"]))
    def test_source_target(self):
        self.assertEqual(route(self.edges,"D",["D"])["unique_length"],0)
    def test_invalid_reuse(self):
        with self.assertRaises(ValueError):
            route(self.edges,"D",["A"],0)

if __name__=="__main__":
    unittest.main()
