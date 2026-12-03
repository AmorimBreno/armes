import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from intervals import merge_intervals


class IntervalsTest(unittest.TestCase):
    def test_disjoint(self):
        self.assertEqual(merge_intervals([(1, 2), (4, 5)]), [(1, 2), (4, 5)])

    def test_overlap(self):
        self.assertEqual(merge_intervals([(1, 4), (3, 6)]), [(1, 6)])

    def test_unsorted(self):
        self.assertEqual(merge_intervals([(5, 8), (1, 3), (2, 6)]), [(1, 8)])


if __name__ == "__main__":
    unittest.main()
