import { App } from "./framework/index.mjs";
import { logger, cors, auth } from "./middleware/index.mjs";
import { installPlugins } from "./plugins/index.mjs";
import { registerRoutes } from "./routes/index.mjs";

export function createServer() {
  const app = new App();
  app.use(logger).use(cors).use(auth);
  registerRoutes(app);
  installPlugins(app);
  return app;
}
