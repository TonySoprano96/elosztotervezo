import unittest
from collision import Obstacle, intersects, plan_clear
from model import Node, Segment

class CollisionTests(unittest.TestCase):
    def setUp(self):
        self.o=Obstacle((1,-1,-1),(2,1,1))
    def test_crossing(self):
        self.assertTrue(intersects((0,0,0),(3,0,0),self.o))
    def test_clear(self):
        self.assertFalse(intersects((0,2,0),(3,2,0),self.o))
    def test_clearance(self):
        self.assertTrue(intersects((0,2,0),(3,2,0),self.o,1))
    def test_diagonal(self):
        with self.assertRaises(ValueError):
            intersects((0,0,0),(3,2,0),self.o)
    def test_detour(self):
        nodes=[Node("D",(0,0,0)),Node("A",(0,2,0)),Node("B",(3,2,0)),Node("T",(3,0,0))]
        segments=[Segment(a,b,True) for a,b in [("D","T"),("D","A"),("A","B"),("B","T")]]
        result=plan_clear(nodes,segments,"D",["T"],[self.o])
        self.assertEqual(result["unique_length"],7)
        self.assertEqual(result["blocked_segments"],[("D","T")])
    def test_blocked(self):
        with self.assertRaises(ValueError):
            plan_clear([Node("D",(0,0,0)),Node("T",(3,0,0))],[Segment("D","T",True)],"D",["T"],[self.o])
