/* eslint-disable */
const fs = require("fs");

function legacyRead(path) {
  if (!fs.existsSync(path)) {
    throw new Error(`Missing file at ${path}`);
  }

  const buffer = new Buffer(fs.readFileSync(path));
  return { buffer };
}

module.exports = { legacyRead };
