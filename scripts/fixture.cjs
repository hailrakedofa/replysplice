#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { readCaseFile } = require("./read-case.cjs");
const { makeFixtures } = require("../src/fixture.cjs");
const usage = "Usage: node scripts/fixture.cjs --out NEW_DIRECTORY [--] CASE.json [CURRENT.json]\n" +
  "Build one synthetic routing case, or a baseline/current pair with shared aliases.\n" +
  "Writes case.json or baseline.json + current.json. Output directory must not exist.\n";

function main(args) {
  if (args.length === 1 && ["-h", "--help"].includes(args[0])) { process.stdout.write(usage); return; }
  if (args[0] !== "--out" || !args[1] || args[1] === "--") throw Error(usage.trimEnd());
  const dir = args[1], positional = args[2] === "--", files = args.slice(positional ? 3 : 2);
  if (files.length < 1 || files.length > 2 || files.some(f => !f || (!positional && f.startsWith("-"))))
    throw Error(usage.trimEnd());
  const inputs = files.map((file, i) => {
    try { return readCaseFile(file); }
    catch { throw Error("Could not read input " + (i + 1) + " as a bounded regular UTF-8 file."); }
  });
  const cases = makeFixtures(...inputs); // Validate every input *before* creating the directory.
  const names = cases.length === 1 ? ["case.json"] : ["baseline.json", "current.json"];
  try { fs.mkdirSync(dir, { mode:0o700 }); }
  catch { throw Error("Choose a new output directory in an existing writable parent. Nothing was overwritten."); }
  try {
    cases.forEach((c, i) => fs.writeFileSync(path.join(dir, names[i]), JSON.stringify(c, null, 2) + "\n",
      { flag:"wx", mode:0o600 }));
  } catch {
    throw Error("Output write failed. The new directory may contain partial files; inspect it before retrying.");
  }
  process.stdout.write("Verified synthetic routing fixture: " + names.join(", ") + "\n");
}
try { main(process.argv.slice(2)); }
catch (err) { process.stderr.write(err.message + "\n"); process.exitCode = 2; }
