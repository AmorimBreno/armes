import { rateLimit } from "../middleware/index.mjs";

export default {
  name: "limits",
  install(app) {
    app.use(rateLimit, { phase: "early", priority: 10, name: "rateLimit" });
  },
};
