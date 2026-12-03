import unittest

from pathing.graph import build_graph
from pathing.ksp import k_shortest_paths

DIAMOND = [("a", "b", 1), ("a", "c", 2), ("b", "d", 2), ("c", "d", 1), ("b", "c", 1)]


class KspTests(unittest.TestCase):
    def test_build_graph(self):
        adj, radj = build_graph([(1, 2, 5), (1, 2, 3), (2, 2, 1), (2, 3, 0)])
        self.assertEqual(adj[1], {2: 3})
        self.assertEqual(radj[2], {1: 3})
        self.assertEqual(adj[3], {})
        with self.assertRaises(ValueError):
            build_graph([(1, 2, -1)])

    def test_shortest(self):
        res = k_shortest_paths(DIAMOND, "a", "d", 1)
        self.assertEqual(res[0][0], 3)
        self.assertEqual(len(res), 1)

    def test_trivial(self):
        self.assertEqual(k_shortest_paths(DIAMOND, "a", "a", 3), [(0, ["a"])])
        self.assertEqual(k_shortest_paths(DIAMOND, "d", "a", 3), [])
        self.assertEqual(k_shortest_paths(DIAMOND, "a", "d", 0), [])

    def test_negative(self):
        with self.assertRaises(ValueError):
            k_shortest_paths([("a", "b", -2)], "a", "b", 1)


if __name__ == "__main__":
    unittest.main()
