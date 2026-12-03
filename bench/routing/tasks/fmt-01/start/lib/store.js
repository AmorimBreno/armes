const fs = require("fs");
const path = require("path");

function carregar() {
  const raw = fs.readFileSync(path.join(__dirname, "data.json"), "utf8");
  return JSON.parse(raw);
}

module.exports = carregar;
