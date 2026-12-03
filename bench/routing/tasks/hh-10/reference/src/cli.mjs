import { readFileSync } from "node:fs";
import { loadConfig } from "./config.mjs";
import { loadTickets } from "./ticket.mjs";
import { buildReport, summarize } from "./report.mjs";

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) out[argv[i].slice(2)] = argv[++i];
    else out._.push(argv[i]);
  }
  return out;
}

function main(argv) {
  const args = parseArgs(argv);
  const cmd = args._[0];
  if (cmd !== "report" && cmd !== "summary") throw new Error(`comando desconhecido: ${cmd}`);
  for (const k of ["config", "tickets", "now"]) if (!args[k]) throw new Error(`faltou --${k}`);
  const config = loadConfig(JSON.parse(readFileSync(args.config, "utf8")));
  const tickets = loadTickets(JSON.parse(readFileSync(args.tickets, "utf8")), config);
  const rows = buildReport(tickets, config, args.now);
  console.log(JSON.stringify(cmd === "summary" ? summarize(rows) : rows, null, 2));
}

try {
  main(process.argv.slice(2));
} catch (e) {
  console.error("error: " + e.message);
  process.exit(2);
}
