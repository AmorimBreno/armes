import unittest
from shifts.picker import pick_shifts


class T(unittest.TestCase):
    def test_empty(self):
        self.assertEqual(pick_shifts([], 3, 0), (0, []))

    def test_simple(self):
        jobs = [(0, 2, 5, "a"), (2, 4, 6, "b"), (1, 3, 7, "c")]
        self.assertEqual(pick_shifts(jobs, 3, 0), (11, [0, 1]))

    def test_gap(self):
        jobs = [(0, 2, 5, "a"), (2, 4, 6, "b")]
        self.assertEqual(pick_shifts(jobs, 3, 1), (6, [1]))

    def test_validation(self):
        with self.assertRaises(ValueError):
            pick_shifts([(3, 3, 1, "a")], 1, 0)


if __name__ == "__main__":
    unittest.main()
