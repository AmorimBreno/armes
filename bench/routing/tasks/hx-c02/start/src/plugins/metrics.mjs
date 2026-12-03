export default {
  name: "metrics",
  install(app) {
    app.use(async (req, res, next) => { await next(); }, { phase: "late", name: "metrics" });
  },
};
