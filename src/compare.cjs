/* Compare two offline capture diagnostics; never executes any request. */
"use strict";
const K = require("./core.js");
const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const uncertain = new Set(["invalid", "invalidPeer", "ambiguous", "unresolved", "unsupported"]);
const classify = ["unchanged", "moved", "outcomeChanged", "methodChanged", "added", "removed", "notComparable"];

function view(row) {
  return { index: row.index, method: row.method, status: row.status,
    reply: row.peer, errorCode: row.errorCode };
}
function groups(rows) {
  const out = new Map();
  for (const row of rows) {
    if (row.id.key === undefined) continue;
    if (!out.has(row.id.key)) out.set(row.id.key, []);
    out.get(row.id.key).push(row);
  }
  return out;
}
function inventory(rows, describe) {
  const counts = new Map();
  for (const row of rows) {
    const fields = describe(row);
    const key = JSON.stringify(fields);
    if (!counts.has(key)) counts.set(key, { fields, count: 0 });
    counts.get(key).count++;
  }
  return counts;
}
function diffInventory(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].sort(compareText).map(key => {
    const a = before.get(key), b = after.get(key);
    return { ...((a || b).fields), before: a?.count || 0, after: b?.count || 0 };
  });
}
const idOf = row => ({ type: row.id.type, value: row.id.value });
const requestInventory = model => inventory(model.requests.filter(r => r.id.key === undefined),
  r => ({ id: idOf(r), method: r.method, status: r.status }));
const replyInventory = model => inventory(model.replies.filter(r => r.peer === null),
  r => ({ id: idOf(r), status: r.status, errorCode: r.errorCode }));

function compareModels(before, after) {
  const a = groups(before.requests), b = groups(after.requests);
  const rows = [...new Set([...a.keys(), ...b.keys()])].sort(compareText).map(key => {
    const left = a.get(key) || [], right = b.get(key) || [];
    const x = left[0], y = right[0];
    // Even an invalid request with a supported ID participates in duplicate detection.
    // It is never paired between captures or claimed to be a valid request.
    let change, moved = false, reason = null;
    if (left.length > 1 || right.length > 1) {
      change = "notComparable"; reason = "duplicate request ID";
    } else if (x?.status === "invalid" || y?.status === "invalid") {
      change = "notComparable"; reason = "invalid request envelope";
    } else if (!x) {
      change = "added";
    } else if (!y) {
      change = "removed";
    } else if (x.method !== y.method) {
      change = "methodChanged"; // reuse is not a comparison of equivalent requests
    } else {
      moved = x.index !== y.index || (x.peer !== null && y.peer !== null && x.peer !== y.peer);
      if (x.status !== y.status || x.errorCode !== y.errorCode ||
          (x.peer === null) !== (y.peer === null)) change = "outcomeChanged";
      else change = moved ? "moved" : "unchanged";
    }
    return { id: idOf(x || y), change, moved, ...(reason ? { reason } : {}),
      before: left.map(view), after: right.map(view) };
  });
  const unkeyedRequests = diffInventory(requestInventory(before), requestInventory(after));
  const unpairedReplies = diffInventory(replyInventory(before), replyInventory(after));
  const counts = Object.fromEntries(classify.map(key => [key, 0]));
  for (const row of rows) counts[row.change]++;
  const inventoryChanges = [...unkeyedRequests, ...unpairedReplies].filter(x => x.before !== x.after).length;
  const differences = counts.outcomeChanged + counts.methodChanged + counts.added + counts.removed + inventoryChanges;
  const movement = rows.filter(r => r.moved).length;
  const incomplete = counts.notComparable > 0 ||
    [...before.requests, ...after.requests, ...before.replies, ...after.replies].some(r => uncertain.has(r.status));
  return {
    format: "replysplice-comparison", version: 1,
    scope: "Routing diagnostics only: no parameter, result body, error message, timing, or delivery verification. Positions are capture slots, not timing.",
    summary: { ...counts, inventoryChanges, differences, movement, incomplete },
    captures: { before: { ...before.summary }, after: { ...after.summary } },
    rows, unkeyedRequests, unpairedReplies
  };
}
function compareCaseTexts(beforeText, afterText) {
  function load(text, label) {
    try {
      const c = K.loadCase(text);
      return K.reconcile(c.requestText, c.responseText);
    } catch (err) {
      throw Error(label + ": " + err.message);
    }
  }
  return compareModels(load(beforeText, "Baseline"), load(afterText, "Current"));
}

module.exports = Object.freeze({ compareCaseTexts });
