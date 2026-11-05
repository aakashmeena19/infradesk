import { startAgent } from "./agent-loop.js";
import { logger } from "./logger.js";

startAgent().catch((error) => {
  logger.error(`Agent stopped: ${String(error)}`);
  process.exit(1);
});
