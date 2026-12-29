/* Materialize replayable synthetic routing cases, not copies of RPC traffic. */
"use strict";
const K = require("./core.js");

// Truth is always the reconciler's model (including its exact numeric lexemes).
// Alias tables are scoped to a single invocation, shared by both sides of a pair.
function vocabulary() {
  const rank = () => {
    const values = new Map();
    return (value) => {
      if (!values.has(value)) values.set(value, values.size + 1);
      return values.get(value);
    };
  };
  const ids = rank(), unsupported = rank(), methods = rank(), codes = rank();
  function project(row) {
    const { type, value } = row.id;
    let synthetic = value, literal;
    switch (type) {
      case "integer":
      case "string":
        // Both kinds share the spelling vocabulary: 7 and "7" still look alike
        // without becoming the same typed ID. No Number(originalID) conversion.
        synthetic = String(ids(value));
        literal = type === "integer" ? synthetic : JSON.stringify(synthetic);
        break;
      case "unsupported":
        synthetic = unsupported(value) + ".5";
        literal = synthetic;
        break;
      case "absent": break; // Omit ID, rather than turning a notification into null.
      case "null": literal = "null"; break;
      case "invalid":
        if (value === "boolean") literal = "false";
        else if (value === "object") literal = "{}";
        else throw Error("Unknown invalid ID class.");
        break;
      default: throw Error("Unknown ID class.");
    }
    return { type, value: synthetic, literal,
      method: row.method === null ? null : "fixture.method" + methods(row.method),
      code: row.errorCode === null ? null : String(-100000 - codes(row.errorCode)) };
  }
  return project;
}

function syntheticEnvelope(row, p) {
  // Canonicalize invalids without copying a possibly identifying bad property.
  // A valid error with a non-supported ID can retain a diagnostic error code.
  const badVersion = row.status === "invalid" && !(row.side === "reply" && p.code !== null);
  const fields = [badVersion ? '"jsonrpc":null' : '"jsonrpc":"2.0"'];
  if (p.literal !== undefined) fields.push('"id":' + p.literal);
  if (row.side === "request") {
    if (p.method !== null) fields.push('"method":' + JSON.stringify(p.method));
  } else if (p.code === null) fields.push('"result":null');
  else fields.push('"error":{"code":' + p.code + ',"message":"Synthetic error"}');
  return "{" + fields.join(",") + "}";
}

function transform(model, project, name) {
  const sides = [model.requests, model.replies];
  const projections = sides.map(rows => rows.map(project));
  const texts = sides.map((rows, side) => "[" +
    rows.map((row, i) => syntheticEnvelope(row, projections[side][i])).join(",") + "]");
  const rebuilt = K.reconcile(...texts);
  for (const [side, rows] of [rebuilt.requests, rebuilt.replies].entries()) {
    if (rows.length !== sides[side].length) throw Error("Fixture routing check failed.");
    for (const [i, row] of rows.entries()) {
      const orig = sides[side][i], p = projections[side][i];
      if (row.index !== orig.index || row.peer !== orig.peer || row.status !== orig.status ||
          row.id.type !== p.type || row.id.value !== p.value || row.method !== p.method ||
          row.errorCode !== p.code) throw Error("Fixture routing check failed.");
    }
  }
  return { format:"replysplice-case", version:1, name, requestText:texts[0], responseText:texts[1] };
}

function makeFixtures(...caseTexts) {
  if (caseTexts.length < 1 || caseTexts.length > 2) throw Error("Choose one case or a baseline/current pair.");
  const models = caseTexts.map((text, i) => {
    try {
      const c = K.loadCase(text);
      return K.reconcile(c.requestText, c.responseText);
    } catch {
      // Existing diagnostics can name a duplicate member supplied by the caller.
      // A shared fixture command must not echo source fields, paths or case names.
      throw Error("Input " + (i + 1) + " is not a supported Replysplice case v1. Inspect the source locally.");
    }
  });
  const project = vocabulary();
  return models.map((m, i) => transform(m, project, models.length === 1 ? "Synthetic routing fixture" :
    i === 0 ? "Synthetic baseline" : "Synthetic current"));
}
module.exports = Object.freeze({ makeFixtures });
