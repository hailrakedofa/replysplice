const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { compareCaseTexts: compare } = require("../src/compare.cjs");
const K = require("../src/core.js");
const stringify = JSON.stringify;
const req = (id, method = "fixture_read", extra = {}) => ({ jsonrpc:"2.0", method, id, ...extra });
const result = (id, value = "fixture-result") => ({ jsonrpc:"2.0", id, result:value });
const fault = (id, code = -32000) => ({ jsonrpc:"2.0", id, error:{code,message:"fixture-private-message"} });
const notification = method => ({ jsonrpc:"2.0", method });
const packed = (name, rq, rp) => stringify({format:"replysplice-case",version:1,name,
  requestText:typeof rq==="string"?rq:stringify(rq),responseText:typeof rp==="string"?rp:stringify(rp)});
const pair = (rq, rp, rq2 = rq, rp2 = rp) => compare(packed("Before fixture",rq,rp),packed("After fixture",rq2,rp2));
const pick = (report, type, value) => report.rows.find(r => r.id.type===type && r.id.value===value);

test("exact lexical integer IDs, strings, zero, and punctuation remain distinct", () => {
  const r = '[{"jsonrpc":"2.0","method":"a","id":9007199254740992},{"jsonrpc":"2.0","method":"b","id":9007199254740993},{"jsonrpc":"2.0","method":"c","id":"9007199254740993"},{"jsonrpc":"2.0","method":"d","id":-0},{"jsonrpc":"2.0","method":"e","id":"i:0"},{"jsonrpc":"2.0","method":"f","id":""}]';
  const p1 = '[{"jsonrpc":"2.0","id":9007199254740992,"result":null},{"jsonrpc":"2.0","id":9007199254740993,"result":null},{"jsonrpc":"2.0","id":"9007199254740993","result":null},{"jsonrpc":"2.0","id":0,"result":null},{"jsonrpc":"2.0","id":"i:0","result":null},{"jsonrpc":"2.0","id":"","result":null}]';
  const p2 = '[{"jsonrpc":"2.0","id":9007199254740992,"result":null},{"jsonrpc":"2.0","id":"9007199254740993","result":null},{"jsonrpc":"2.0","id":9007199254740993,"error":{"code":-1,"message":"changed"}},{"jsonrpc":"2.0","id":-0,"result":null},{"jsonrpc":"2.0","id":"i:0","result":null},{"jsonrpc":"2.0","id":"","result":null}]';
  const x=pair(r,p1,r,p2);
  assert.equal(x.rows.length,6);
  assert.equal(pick(x,"integer","9007199254740992").change,"unchanged");
  assert.equal(pick(x,"integer","9007199254740993").change,"outcomeChanged");
  assert.equal(pick(x,"string","9007199254740993").change,"moved");
  assert.equal(pick(x,"integer","0").change,"unchanged");
  assert.equal(pick(x,"string","i:0").change,"unchanged");
  assert.equal(pick(x,"string","").change,"unchanged");
});

test("status transitions, fault code changes, method reuse, added/removed, slot movement", () => {
  const before = [req(1),req(2),req(3),req(4),req(5),req(6)];
  const after = [req(2),req(1),req(3),req(4,"other"),req(7),req(6)];
  const x=pair(before,[result(1),fault(2,-2),result(3),result(4),result(5)],after,
    [result(2),fault(1,-3),result(4),result(7),result(6)]);
  assert.deepEqual(x.rows.map(r=>r.change),["outcomeChanged","outcomeChanged","outcomeChanged","methodChanged","removed","outcomeChanged","added"]);
  assert.equal(pick(x,"integer","6").before[0].status,"missing");
  assert.equal(pick(x,"integer","6").after[0].status,"result");
  assert.equal(pick(x,"integer","3").after[0].status,"missing");
  assert.equal(x.summary.differences,7);
  const code=pair([req(1)],[fault(1,-2)],[req(1)],[fault(1,-3)]);
  assert.equal(code.rows[0].change,"outcomeChanged");
  assert.equal(code.rows[0].before[0].errorCode,"-2");
  assert.equal(code.rows[0].after[0].errorCode,"-3");
});

test("duplicates and invalid requests stay unpaired across captures", () => {
  const a=[req(1),req(1),req(2,{not:"a string"}),req(3)];
  const b=[req(1),req(2),req(3)];
  const x=pair(a,[result(1),result(3)],b,[result(1),result(2),result(3)]);
  assert.equal(pick(x,"integer","1").change,"notComparable");
  assert.equal(pick(x,"integer","1").before.length,2);
  assert.equal(pick(x,"integer","2").reason,"invalid request envelope");
  assert.equal(x.summary.incomplete,true);
  assert.equal(x.summary.notComparable,2);
  const dupReplies=pair([req(1)],[result(1),result(1)],[req(1)],[result(1)]);
  assert.equal(dupReplies.rows[0].change,"outcomeChanged");
  assert.equal(dupReplies.rows[0].before[0].reply,null);
  assert.equal(dupReplies.summary.incomplete,true);
});

test("notification inventory counts without guessing identity, unpaired replies preserve typed IDs", () => {
  const x=pair([notification("a"),notification("a"),req(1)],[result(1),result("extra")],
    [notification("b"),notification("a"),req(1)],[result(1),result(7)]);
  assert.equal(x.rows[0].change,"unchanged");
  assert.equal(x.summary.inventoryChanges,4);
  assert.equal(x.summary.incomplete,false);
  assert.deepEqual(x.unkeyedRequests.map(i=>[i.method,i.before,i.after]),[["a",2,1],["b",0,1]]);
  assert.deepEqual(x.unpairedReplies.map(i=>[i.id.type,i.id.value,i.before,i.after]),[["integer","7",0,1],["string","extra",1,0]]);
});

test("unsupported, null and invalid identities are marked incomplete", () => {
  const rq=[req(null),req(1.25),req(true),req(1)];
  const x=pair(rq,[result(1),result(null)]);
  assert.equal(x.summary.incomplete,true);
  assert.equal(x.summary.differences,0);
  assert.equal(x.unkeyedRequests.length,3);
  assert.equal(x.unpairedReplies.length,1);
});

test("payload and case name excluded and payload differences are not diagnosed", () => {
  const a=packed("private-case-A",[req(1,"fixture_read",{params:["private-param-A"]})],[result(1,"private-result-A")]);
  const b=packed("private-case-B",[req(1,"fixture_read",{params:["private-param-B"]})],[result(1,"private-result-B")]);
  const x=compare(a,b), y=stringify(x);
  assert.equal(x.summary.differences,0);
  for(const hidden of ["private-case","private-param","private-result","params","responseText","requestText"])
    assert.equal(y.includes(hidden),false,hidden);
  const z=stringify(pair([req(1)],[fault(1)]));
  assert.equal(z.includes("fixture-private-message"),false);
});

test("deterministic permutation oracle, compare request/reply slots without positional matching", () => {
  const ids=[7,"7","",8,"i:7",0];
  const q=ids.map(id=>req(id));
  const p=ids.map(id=>result(id));
  function* permutations(xs) {
    if(!xs.length){yield [];return;}
    for(let i=0;i<xs.length;i++) for(const tail of permutations(xs.filter((_,j)=>i!==j))) yield [xs[i],...tail];
  }
  let count=0;
  for(const perm of permutations(ids)){
    const x=pair(q,p,q,perm.map(id=>result(id)));
    const moves=ids.filter((id,i)=>perm[i]!==id).length;
    assert.equal(x.summary.differences,0);
    assert.equal(x.summary.movement,moves);
    assert.equal(x.summary.moved,moves);
    assert.equal(x.summary.incomplete,false);
    for(let i=0;i<ids.length;i++){
      const id=ids[i], row=pick(x,typeof id==="string"?"string":"integer",String(id));
      assert.equal(row.before[0].reply,i+1);
      assert.equal(row.after[0].reply,perm.indexOf(id)+1);
    }
    count++;
  }
  assert.equal(count,720);
});

test("largest bounded fixture comparisons preserve all IDs, independent of order",()=>{
  const q=Array.from({length:K.MAX_ROWS},(_,i)=>req(i));
  const p=q.map(x=>result(x.id));
  const x=pair(q,p,q,p.slice().reverse());
  assert.equal(x.rows.length,2000);
  assert.equal(x.summary.movement,2000);
  assert.equal(x.summary.differences,0);
  assert.equal(pick(x,"integer","1999").after[0].reply,1);
  assert.equal(pick(x,"integer","0").after[0].reply,2000);
});

test("invalid cases and duplicate members preserve old rejection rules",()=>{
  const ok=packed("Good",[req(1)],[result(1)]);
  const repeated=packed("Repeated",'[{"jsonrpc":"2.0","id":1,"id":2,"method":"x"}]',[]);
  assert.throws(()=>compare(repeated,ok),/Baseline:.*repeated object member/);
  assert.throws(()=>compare(ok,"{}"),/Current:.*case v1/);
  assert.throws(()=>compare(ok,packed("Too many",Array.from({length:2001},(_,i)=>req(i)),[])),/Current:.*2,000/);
});

test("actual CLI commands return correct structured output and exit codes",()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"replysplice-compare-test-"));
  try{
    const script=path.join(__dirname,"../scripts/compare.cjs");
    const file=(name,body)=>{const f=path.join(dir,name);fs.writeFileSync(f,body);return f;};
    const a=file("baseline case.json",packed("A",[req(1),req("1")],[result(1),result("1")]));
    const b=file("current case.json",packed("B",[req(1),req("1")],[result("1"),result(1)]));
    const c=file("changed.json",packed("C",[req(1),req("1")],[result("1"),fault(1)]));
    const d=file("ambiguous.json",packed("D",[req(1),req(1)],[]));
    const e=file("notification.json",packed("E",[notification("n")],[]));
    const bad=file("bad.json","{}");
    const run=(...args)=>spawnSync(process.execPath,[script,...args],{encoding:"utf8",maxBuffer:8*1024*1024});
    assert.equal(run("--help").status,0);
    const normal=run(a,b);assert.equal(normal.status,0);assert.match(normal.stdout,/moved only: 2/);
    const json=run("--json",a,b);assert.equal(json.status,0);
    assert.equal(JSON.parse(json.stdout).summary.moved,2);
    assert.equal(run("--check",a,b).status,0);
    assert.equal(run("--check","--check-order",a,b).status,1);
    assert.equal(run("--check",a,c).status,1);
    assert.equal(run(a,c).status,0);
    assert.equal(run("--check",d,d).status,3);
    assert.equal(run("--check",e,e).status,0);
    assert.equal(run("--check",a,d).status,1); // difference takes precedence over incomplete
    for(const args of [[a,bad],[a,dir],[a,path.join(dir,"nothing")],["--bogus",a,b],["--check-order",a,b],[a],["--json","--json",a,b]]){
      const r=run(...args);assert.equal(r.status,2);assert.equal(r.stdout,"");assert.match(r.stderr,/Usage:/);
    }
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});

test("shipped sample is runnable and demonstrates useful observed changes",()=>{
  const script=path.join(__dirname,"../scripts/compare.cjs");
  const baseline=path.join(__dirname,"../examples/crossed-batch.json");
  const current=path.join(__dirname,"../examples/second-observation.json");
  const r=spawnSync(process.execPath,[script,"--json",baseline,current],{encoding:"utf8"});
  assert.equal(r.status,0);
  const x=JSON.parse(r.stdout);
  assert.equal(x.summary.outcomeChanged,2);
  assert.equal(x.summary.moved,3);
  assert.equal(x.summary.inventoryChanges,1);
  assert.equal(x.summary.differences,3);
  assert.equal(x.captures.before.pairs,4);
  assert.equal(x.captures.after.pairs,5);
  assert.equal(x.summary.incomplete,false);
  assert.equal(pick(x,"integer","8").before[0].status,"fault");
  assert.equal(pick(x,"integer","8").after[0].status,"result");
  assert.equal(pick(x,"string","net").before[0].status,"missing");
  assert.equal(pick(x,"string","net").after[0].status,"result");
  assert.equal(spawnSync(process.execPath,[script,"--check",baseline,current],{encoding:"utf8"}).status,1);
});
