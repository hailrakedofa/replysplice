#!/usr/bin/env node
"use strict";
const { readCaseFile: read } = require("./read-case.cjs");
const { compareCaseTexts } = require("../src/compare.cjs");
const MAX_PRINTED = 50;
const usage = "Usage: node scripts/compare.cjs [--json] [--check] [--check-order] BASELINE.json CURRENT.json\n" +
  "Compare two local Replysplice case v1 files. --check fails on observed routing differences; " +
  "--check-order includes slot movement. Unknown identities make the check incomplete.\n" +
  "Exit: 0 comparison completed (or check found no difference), 1 check found differences, 2 input/usage error, 3 check incomplete.\n";

const json = JSON.stringify;
const text = value => {
  const str = json(value);
  return str.length > 145 ? str.slice(0, 142) + "..." : str;
};
function slot(rows) {
  if (!rows.length) return "not observed";
  if (rows.length !== 1) return rows.length + " requests";
  const x = rows[0];
  return text(x.method) + " : " + x.status + (x.errorCode === null ? "" : " (" + x.errorCode + ")") +
    " [request " + x.index + ", reply " + (x.reply ?? "none") + "]";
}
function render(report) {
  const s = report.summary, lines = [
    "Replysplice · capture comparison",
    "Routing diagnostics only. No result payload, parameter or timing validation.",
    "",
    "Request IDs: " + report.rows.length + "  unchanged: " + s.unchanged + "  moved only: " + s.moved +
      "  outcome changed: " + s.outcomeChanged + "  method reused: " + s.methodChanged +
      "  added: " + s.added + "  removed: " + s.removed + "  not comparable: " + s.notComparable,
    "Inventory changes: " + s.inventoryChanges + "  slot movement: " + s.movement +
      "  incomplete: " + (s.incomplete ? "YES" : "no")
  ];
  const entries = report.rows.filter(r => r.change !== "unchanged").map(r =>
    r.change + " " + r.id.type + " " + text(r.id.value) + ": " + slot(r.before) + " -> " + slot(r.after) +
    (r.reason ? " (" + r.reason + ")" : ""));
  for (const [label, inventory] of [["Unkeyed request", report.unkeyedRequests], ["Unpaired reply", report.unpairedReplies]]) {
    for (const { before, after, ...fields } of inventory) {
      if (before !== after) entries.push(label + " " + text(fields) + ": " + before + " -> " + after);
    }
  }
  if (entries.length) lines.push("", ...entries.slice(0, MAX_PRINTED));
  else lines.push("", "No observed routing differences or slot movement.");
  if (entries.length > MAX_PRINTED) lines.push("… " + (entries.length - MAX_PRINTED) + " more entries; use --json for the full comparison.");
  if (s.incomplete) lines.push("Some entries are ambiguous or invalid. This comparison cannot establish correspondence for all requests/replies.");
  return lines.join("\n") + "\n";
}
function main(args) {
  if (args.length === 1 && ["--help", "-h"].includes(args[0])) {
    process.stdout.write(usage); return 0;
  }
  const flags = new Set(), files = [];
  let positional = false;
  for (const arg of args) {
    if (!positional && arg === "--") { positional = true; continue; }
    if (!positional && arg.startsWith("-")) {
      if (!["--json", "--check", "--check-order"].includes(arg) || flags.has(arg))
        throw Error("Unknown or repeated option: " + arg);
      flags.add(arg);
    } else files.push(arg);
  }
  if (files.length !== 2) throw Error("Provide exactly two saved case files.");
  if (flags.has("--check-order") && !flags.has("--check")) throw Error("--check-order also requires --check.");
  const report = compareCaseTexts(read(files[0]), read(files[1]));
  process.stdout.write(flags.has("--json") ? json(report, null, 2) + "\n" : render(report));
  if (flags.has("--check")) {
    if (report.summary.differences > 0 || (flags.has("--check-order") && report.summary.movement > 0)) return 1;
    if (report.summary.incomplete) return 3;
  }
  return 0;
}
try { process.exitCode = main(process.argv.slice(2)); }
catch (err) { process.stderr.write(err.message + "\n" + usage); process.exitCode = 2; }
