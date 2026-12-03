import { audited } from "../lib/audited.mjs";

export function registerReports(app) {
  app.route("GET", "/reports/42", audited("report.read", async (req, res) => {
    res.body = { id: 42, owner: req.user };
  }));
}
