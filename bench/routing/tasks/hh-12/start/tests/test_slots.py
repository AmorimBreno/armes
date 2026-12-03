import unittest
from sched import find_slot, free_starts, schedule_many


class Basic(unittest.TestCase):
    def test_single_busy(self):
        p = {"busy": [(60, 120)]}
        self.assertEqual(find_slot([p], 30, 0, 0, 1000), 0)
        self.assertEqual(find_slot([p], 61, 0, 0, 1000), 120)

    def test_buffer(self):
        p = {"busy": [(100, 200)]}
        self.assertEqual(find_slot([p], 30, 10, 61, 1000), 210)
        self.assertEqual(free_starts([p], 30, 10, 0, 400), [(0, 61), (210, 371)])

    def test_two_people(self):
        a = {"busy": [(0, 100)]}
        b = {"busy": [(100, 200)]}
        self.assertEqual(find_slot([a, b], 10, 0, 0, 1000), 200)

    def test_schedule(self):
        ps = {"ana": {}, "bia": {"busy": [(0, 30)]}}
        reqs = [{"id": "r1", "duration": 60, "who": ["ana", "bia"], "earliest": 0, "latest": 500},
                {"id": "r2", "duration": 60, "who": ["ana"], "earliest": 0, "latest": 500}]
        self.assertEqual(schedule_many(ps, reqs, 0), {"r1": 30, "r2": 90})


if __name__ == "__main__":
    unittest.main()
