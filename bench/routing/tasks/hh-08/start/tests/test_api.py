import unittest

from tracker import Api, TaskService, TaskRepo, EventBus


def make():
    bus = EventBus()
    return Api(TaskService(TaskRepo(), bus)), bus


class ApiTests(unittest.TestCase):
    def test_crud(self):
        api, bus = make()
        st, b = api.handle("POST", "/tasks", {"title": " a "})
        self.assertEqual((st, b["title"], b["status"]), (201, "a", "todo"))
        st, b = api.handle("PATCH", "/tasks/1", {"status": "doing"})
        self.assertEqual(b["status"], "doing")
        self.assertEqual(api.handle("DELETE", "/tasks/1")[1], {"deleted": 1})
        self.assertEqual(api.handle("GET", "/tasks/1")[0], 404)
        self.assertEqual([e["name"] for e in bus.log], ["task.created", "task.updated", "task.deleted"])

    def test_export_import_roundtrip_v1(self):
        api, _ = make()
        api.handle("POST", "/tasks", {"title": "x", "status": "done"})
        api.handle("POST", "/tasks", {"title": "y", "assignee": "ana"})
        st, dump = api.handle("GET", "/export")
        api2, _ = make()
        st, r = api2.handle("POST", "/import", dump)
        self.assertEqual(r, {"created": {"1": 1, "2": 2}})

    def test_reports(self):
        api, _ = make()
        api.handle("POST", "/tasks", {"title": "x"})
        self.assertEqual(api.handle("GET", "/reports/summary")[1]["total"], 1)


if __name__ == "__main__":
    unittest.main()
