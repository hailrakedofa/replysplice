/* Pure, transport-free JSON-RPC capture reconciliation. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SpliceCore = factory();
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const MAX_CHARS = 512 * 1024, MAX_ROWS = 2000, MAX_DEPTH = 96;
  const own = (o, k) => Object.hasOwn(o, k);
  const object = v => v !== null && typeof v === "object" && !Array.isArray(v);
  const NUMBER_OR_STRING = /"(?:\\[\s\S]|[^"\\])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const labels = Object.freeze({result:"Result",fault:"RPC error",missing:"Missing reply",extra:"Unmatched reply",notification:"Notification",ambiguous:"Ambiguous ID",unresolved:"Null ID",unsupported:"Unsupported ID",invalid:"Invalid entry",invalidPeer:"Invalid peer"});
  const attention = s => !["result","notification"].includes(s);
  function rejectRepeatedMembers(text, side) {
    const stack = []; let previous = null;
    // The input has already passed JSON.parse. A colon therefore always follows a member name.
    const pieces = /"(?:\\[\s\S]|[^"\\])*"|[{}\[\]:]/g;
    for (const match of text.matchAll(pieces)) {
      const t = match[0];
      if (t === "{") stack.push(new Set());
      else if (t === "[") stack.push(null);
      else if (t === "}" || t === "]") stack.pop();
      else if (t === ":") {
        const seen = stack[stack.length-1], key = JSON.parse(previous);
        if (seen.has(key)) throw Error(side + ": repeated object member " + JSON.stringify(key.slice(0,80)) + ". Keep one value so the capture is unambiguous.");
        seen.add(key);
      }
      previous = t;
    }
  }
  function read(text, side) {
    if (typeof text !== "string" || text.length > MAX_CHARS) throw Error(side + ": use at most 524,288 characters per capture.");
    if (!text.trim() && side === "Replies") return [[], []];
    let depth = 0, quoted = false, escaped = false;
    for (const c of text) {
      if (quoted) { if (escaped) escaped = false; else if (c === "\\") escaped = true; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === "{" || c === "[") { if (++depth > MAX_DEPTH) throw Error(side + ": maximum nesting is 96 levels."); }
      else if (c === "}" || c === "]") depth--;
    }
    let array;
    try { array = JSON.parse(text); } catch { throw Error(side + ": invalid JSON. Check commas, quotes and brackets."); }
    rejectRepeatedMembers(text,side);
    if (!Array.isArray(array)) throw Error(side + ": paste a JSON array, not a single object.");
    if (!array.length && side === "Requests") throw Error("Requests: a request batch cannot be empty.");
    if (array.length > MAX_ROWS) throw Error(side + ": maximum 2,000 entries per side.");
    // A second, lexical view retains integer IDs without passing them through IEEE-754.
    // Validity was already checked. String tokens are never changed, including escaped quotes.
    const exact = JSON.parse(text.replace(NUMBER_OR_STRING, t => t[0] === '"' ? t : '"' + t + '"'));
    return [array, exact];
  }
  function identity(o, mirror) {
    if (!object(o) || !own(o,"id")) return {type:"absent",value:""};
    if (o.id === null) return {type:"null",value:"null"};
    if (typeof o.id === "string") return {type:"string",value:o.id,key:"s:"+o.id};
    if (typeof o.id === "number") {
      const spelling = mirror.id;
      if (/^-?(?:0|[1-9]\d*)$/.test(spelling)) {
        const value = spelling === "-0" ? "0" : spelling;
        return {type:"integer",value,key:"i:"+value};
      }
      return {type:"unsupported",value:spelling};
    }
    return {type:"invalid",value:typeof o.id};
  }
  function inspect(raw, mirror, side, i) {
    const id = identity(raw,mirror), request = side === "request";
    const row = {side,index:i+1,id,method:request && object(raw) && typeof raw.method === "string" ? raw.method : null,
      peer:null, status:null, note:"", errorCode:null};
    function mark(status, note) { row.status=status; row.note=note; return row; }
    if (!object(raw)) return mark("invalid","An envelope must be a JSON object.");
    if (raw.jsonrpc !== "2.0") return mark("invalid",'Expected jsonrpc: "2.0".');
    if (request) {
      if (typeof raw.method !== "string") return mark("invalid","A request needs a string method.");
      if (own(raw,"params") && !Array.isArray(raw.params) && !object(raw.params)) return mark("invalid","If present, params must be an object or array.");
    } else {
      if (id.type === "absent") return mark("invalid","The response envelope has no id member.");
      if (own(raw,"result") === own(raw,"error")) return mark("invalid","A reply must contain exactly one of result or error.");
      if (own(raw,"error")) {
        if (!object(raw.error) || typeof raw.error.code !== "number" || !Number.isSafeInteger(raw.error.code) || typeof raw.error.message !== "string") return mark("invalid","Expected an error object with a safe integer code and a string message.");
        if (!/^-?(0|[1-9]\d*)$/.test(mirror.error.code)) return mark("invalid","Use a plain integer for error.code in this inspector.");
        row.errorCode = String(raw.error.code);
      }
    }
    if (id.type === "absent") return mark("notification","No id member. A notification does not expect a reply.");
    if (id.type === "unsupported") return mark("unsupported","Fractional and exponent-form IDs are outside this tool's integer-ID profile; no guessed pairing.");
    if (id.type === "invalid") return mark("invalid","An ID must be a string, number or null.");
    if (id.type === "null") return mark("unresolved","An explicit null is not a notification. Null may mean an unknown ID, so no pairing is inferred.");
    return row;
  }
  function reconcile(requestText, responseText) {
    const [rq,qe] = read(requestText,"Requests"), [rp,pe] = read(responseText,"Replies");
    const requests = rq.map((v,i)=>inspect(v,qe[i],"request",i));
    const replies = rp.map((v,i)=>inspect(v,pe[i],"reply",i));
    const groups = new Map();
    for (const row of [...requests,...replies]) {
      if (row.id.key === undefined) continue;
      const group = groups.get(row.id.key) || {request:[],reply:[]};
      group[row.side].push(row); groups.set(row.id.key,group);
    }
    for (const group of groups.values()) {
      const a=group.request, b=group.reply;
      if (a.length>1 || b.length>1) {
        for (const row of [...a,...b]) if (!row.status) { row.status="ambiguous"; row.note="This typed ID appears on "+a.length+" request(s) and "+b.length+" reply/replies. There is no unique pairing."; }
        continue;
      }
      const x=a[0], y=b[0];
      if (!x) { if (!y.status) { y.status="extra"; y.note="No request in this capture has this typed ID."; } continue; }
      if (!y) { if (!x.status) { x.status="missing"; x.note="No reply in this capture has this typed ID."; } continue; }
      if (x.status || y.status) {
        for (const row of [x,y]) if (!row.status) { row.status="invalidPeer"; row.note="The opposite envelope with this ID is invalid. No pair is claimed."; }
        continue;
      }
      x.peer=y.index; y.peer=x.index;
      x.status = y.status = y.errorCode === null ? "result" : "fault"; x.errorCode=y.errorCode;
      x.note = y.note = y.errorCode === null ? "A unique result matched by ID type and value." : "A valid RPC error matched by ID (code "+y.errorCode+"). It is not a missing reply.";
    }
    const ledger = [...requests,...replies.filter(r=>r.peer===null)];
    const summary = {
      requestCount:requests.length, replyCount:replies.length, pairs:requests.filter(r=>r.peer!==null).length,
      reordered:requests.filter(r=>r.peer!==null && r.peer!==r.index).length,
      faults:requests.filter(r=>r.status==="fault").length, notifications:requests.filter(r=>r.status==="notification").length,
      attention:ledger.filter(r=>attention(r.status)).length
    };
    return {requests,replies,ledger,summary};
  }
  function report(model) {
    const clean = r => ({index:r.index,id:{type:r.id.type,value:r.id.value},...(r.method!==null?{method:r.method}:{}),status:r.status,peer:r.peer,...(r.errorCode!==null?{errorCode:r.errorCode}:{}),note:r.note});
    return {format:"replysplice-report",version:1,summary:{...model.summary},requests:model.requests.map(clean),replies:model.replies.map(clean)};
  }
  function makeCase(name,requestText,responseText) {
    if (typeof name!=="string" || name.length>90 || !name.trim()) throw Error("Give the case a name (1–90 characters).");
    reconcile(requestText,responseText);
    return {format:"replysplice-case",version:1,name:name.trim(),requestText,responseText};
  }
  function loadCase(text) {
    if (typeof text!=="string" || text.length > 4*MAX_CHARS+2048) throw Error("Case file is too large.");
    let x; try {x=JSON.parse(text);} catch {throw Error("Case file is not valid JSON.");}
    if (!object(x) || x.format!=="replysplice-case" || x.version!==1) throw Error("Choose a Replysplice case v1, not a report or an RPC batch.");
    return makeCase(x.name,x.requestText,x.responseText);
  }
  function idLabel(id) { return id.type==="string" ? JSON.stringify(id.value) : id.type==="absent" ? "no id" : id.type==="invalid" ? "invalid id" : id.value; }
  return Object.freeze({MAX_CHARS,MAX_ROWS,labels,attention,reconcile,report,makeCase,loadCase,idLabel});
});
