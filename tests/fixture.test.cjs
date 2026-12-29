"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { makeFixtures } = require("../src/fixture.cjs");
const { compareCaseTexts } = require("../src/compare.cjs");
const K = require("../src/core.js");
const json = JSON.stringify;
const pack = (q, r, name="CASE-SENTINEL") => json({format:"replysplice-case",version:1,name,
  requestText:typeof q==="string"?q:json(q),responseText:typeof r==="string"?r:json(r)});
const request = (id, method="METHOD-SENTINEL")=>({jsonrpc:"2.0",method,id,params:{"PARAM-KEY":"PARAM-VALUE"}});
const result = id=>({jsonrpc:"2.0",id,result:{"RESULT-KEY":"RESULT-VALUE"}});
const fault = (id,code=-32612)=>({jsonrpc:"2.0",id,error:{code,message:"ERROR-MSG",data:"ERROR-DATA"}});
const model = c => K.reconcile(c.requestText,c.responseText);
const cli = (script,...args)=>spawnSync(process.execPath,[path.join(__dirname,"../scripts",script+".cjs"),...args],{encoding:"utf8"});
function temp(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"replysplice-fixture-test-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test("replayable allowed fields only; source fields, case names, methods and values are not copied", () => {
  const a=pack([request("ID-SENTINEL"),request(-2002002,"METHOD-TWO"),{jsonrpc:"2.0",method:"NOTICE-SENTINEL"}],
    [result(-2002002),fault("ID-SENTINEL"),result("ORPHAN-SENTINEL")]);
  const [c]=makeFixtures(a);
  for (const word of ["CASE-SENTINEL","ID-SENTINEL","METHOD","PARAM","RESULT","ERROR","ORPHAN","NOTICE","-2002002","-32612"])
    assert.ok(!json(c).includes(word),word);
  assert.deepEqual(Object.keys(c),["format","version","name","requestText","responseText"]);
  const q=JSON.parse(c.requestText),r=JSON.parse(c.responseText);
  assert.deepEqual(q.map(x=>x.method),["fixture.method1","fixture.method2","fixture.method3"]);
  assert.deepEqual(q.map(x=>x.id),["1",2,undefined]);
  assert.deepEqual(r.map(x=>x.id),[2,"1","3"]);
  assert.deepEqual(r.map(x=>x.error||x.result),[null,{code:-100001,message:"Synthetic error"},null]);
  assert.deepEqual(K.loadCase(json(c)),c);
  const m=model(c);
  assert.deepEqual(m.requests.map(x=>[x.status,x.peer]),[["fault",2],["result",1],["notification",null]]);
  assert.equal(m.replies[2].status,"extra");
  assert.equal(json(makeFixtures(a)),json(makeFixtures(a)));
});

test("exact source integer lexemes and quoted lookalikes neither merge nor invent numeric matches", () => {
  const ids=['9007199254740992','9007199254740993','"9007199254740993"','-0','"0"','"-0"','""','"__proto__"'];
  const q='['+ids.map(id=>'{"jsonrpc":"2.0","method":"old","id":'+id+'}').join(",")+']';
  const r='['+[...ids].reverse().map(id=>'{"jsonrpc":"2.0","id":'+(id==='-0'?'0':id)+',"result":42}').join(",")+']';
  const [c]=makeFixtures(pack(q,r)),rq=JSON.parse(c.requestText), m=model(c);
  assert.deepEqual(rq.map(x=>x.id),[1,2,"2",3,"3","4","5","6"]);
  assert.deepEqual(m.requests.map(x=>x.peer),[8,7,6,5,4,3,2,1]);
  assert.equal(m.summary.pairs,8);
});

test("duplicates, unsupported/invalid/null types, invalid peers, missing and extra remain honest", () => {
  const q=[request("D"),request("D"),request("bad-peer"),request(null),request(false),request({secret:"abc"}),
    {jsonrpc:"2.0",method:"ping"},7,request(1.25),request(8),{...request("bad-req"),jsonrpc:"1.0"}];
  const r=[result("D"),{jsonrpc:"2.0",id:"bad-peer",error:{}},fault(false,4),fault(null,5),
    fault(1.25,6),result("extra"),result("bad-req"),{},fault({pii:"no"},77)];
  const [c]=makeFixtures(pack(q,r)); const m=model(c);
  assert.deepEqual(m.requests.map(x=>x.status),["ambiguous","ambiguous","invalidPeer","unresolved","invalid","invalid",
    "notification","invalid","unsupported","missing","invalid"]);
  assert.deepEqual(m.replies.map(x=>x.status),["ambiguous","invalid","invalid","unresolved","unsupported","extra","invalidPeer","invalid","invalid"]);
  assert.equal(m.summary.pairs,0);
  assert.equal(m.replies[2].errorCode,"-100001");
  assert.equal(m.replies[8].errorCode,"-100004");
  assert.equal(m.requests[8].id.value,m.replies[4].id.value);
  for(const sentinel of ["abc","pii","bad-peer","bad-req","secret"])assert.ok(!json(c).includes(sentinel));
});

test("pair aliases span files; order, method reuse, code changes, unkeyed and orphan inventories survive", () => {
  const a=pack([request("old","one"),request("keep","two"),request("change","three"),request("code","four"),request("same","five"),request("dup"),request("dup"),{jsonrpc:"2.0",method:"announce"}],
    [fault("keep",20),fault("code",40),result("change"),fault("same",20),result("orphan")]);
  const b=pack([request("new","six"),request("change","newmethod"),request("same","five"),request("keep","two"),request("code","four"),request("dup")],
    [fault("same",20),fault("keep",20),fault("code",41),result("new"),result("orphan2")]);
  const [x,y]=makeFixtures(a,b);
  const [rq1,rq2]=[x,y].map(z=>JSON.parse(z.requestText));
  assert.equal(rq1[1].id,rq2[3].id);
  assert.equal(rq1[1].method,rq2[3].method);
  assert.notEqual(rq1[2].method,rq2[1].method);
  assert.notEqual(rq1[0].id,rq2[0].id);
  const original=compareCaseTexts(a,b),generated=compareCaseTexts(json(x),json(y));
  assert.deepEqual(generated.summary,original.summary);
  assert.deepEqual(generated.captures,original.captures);
  assert.equal(generated.rows.find(r=>r.id.value===rq1[3].id).change,"outcomeChanged");
  assert.equal(generated.rows.find(r=>r.id.value===rq1[2].id).change,"methodChanged");
  assert.equal(generated.rows.find(r=>r.id.value===rq1[5].id).change,"notComparable");
  assert.equal(generated.summary.inventoryChanges,3);
});

test("equivalent payload replacements leave identical fixture bytes", () => {
  const x=pack([{...request("A"),extension:[1,2,3]}],[{...fault("A"),meta:"original"}],"before");
  const y=pack([{jsonrpc:"2.0",method:"entirely different method",id:"B",params:["changed"]}],
    [{jsonrpc:"2.0",id:"B",error:{code:-14321,message:"different",data:[1,2]}}],"after");
  assert.deepEqual(makeFixtures(x),makeFixtures(y));
  assert.throws(()=>makeFixtures());
  assert.throws(()=>makeFixtures(x,y,x));
});

test("deterministic independent positional/typed-equality oracle on 240 synthetic pairs", () => {
  let seed=0x5eec0ffe;
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed / 0x100000000 * n);};
  // This oracle works directly on plain synthetic envelopes, not on either comparison implementation.
  const ids=[100,200,300,"100","200","m","x","",null];
  const methods=["a","b","x","__proto__"];
  function create() {
    const q=Array.from({length:1+rand(8)},()=>request(ids[rand(ids.length)],methods[rand(methods.length)]));
    const r=Array.from({length:rand(9)},()=>rand(4)?result(ids[rand(ids.length)]):fault(ids[rand(ids.length)],[-13,-77,-88][rand(3)]));
    if(rand(2))delete q[rand(q.length)].id;
    return [q,r];
  }
  function independent(q,r) {
    return q.map(x=>{
      if(!Object.hasOwn(x,"id"))return ["notification",null];
      if(x.id===null)return ["unresolved",null];
      const peers=r.map((y,i)=>[y,i+1]).filter(([y])=>y.id===x.id);
      if(q.filter(z=>z.id===x.id).length>1||peers.length>1)return ["ambiguous",null];
      if(!peers.length)return ["missing",null];
      return [peers[0][0].error?"fault":"result",peers[0][1]];
    });
  }
  const distinct=new Set();
  for(let i=0;i<240;i++){
    const inputs=[create(),create()];
    distinct.add(json(inputs));
    const out=makeFixtures(...inputs.map(([q,r])=>pack(q,r)));
    const sourceRows=[],outRows=[],sourceMethods=[],outMethods=[],sourceCodes=[],outCodes=[];
    for(let s=0;s<2;s++){
      const [q,r]=inputs[s],oq=JSON.parse(out[s].requestText),or=JSON.parse(out[s].responseText);
      assert.deepEqual(independent(oq,or),independent(q,r));
      assert.deepEqual(model(out[s]).requests.map(x=>[x.status,x.peer]),independent(q,r));
      sourceRows.push(...q,...r);outRows.push(...oq,...or);
      sourceMethods.push(...q.map(x=>x.method));outMethods.push(...oq.map(x=>x.method));
      sourceCodes.push(...r.filter(x=>x.error).map(x=>x.error.code));
      outCodes.push(...or.filter(x=>x.error).map(x=>x.error.code));
    }
    assert.deepEqual(outRows.map(x=>typeof x.id),sourceRows.map(x=>typeof x.id));
    function classes(xs){const m=new Map();return xs.map(x=>{if(!m.has(x))m.set(x,m.size);return m.get(x);});}
    assert.deepEqual(classes(outRows.map(x=>x.id)),classes(sourceRows.map(x=>x.id)));
    assert.deepEqual(classes(outMethods),classes(sourceMethods));
    assert.deepEqual(classes(outCodes),classes(sourceCodes));
    const ss=inputs.map(([q,r])=>pack(q,r));
    assert.deepEqual(compareCaseTexts(...out.map(x=>json(x))).summary,compareCaseTexts(...ss).summary);
  }
  assert.equal(distinct.size,240);
});

test("up to 2,000 distinct IDs and repeated methods keep full reverse correspondence without intermediate payloads", () => {
  const q=Array.from({length:2000},(_,i)=>request("old"+i,"custom"+(i%67)));
  const r=q.map(x=>result(x.id)).reverse();
  const [c]=makeFixtures(pack(q,r)); const m=model(c);
  assert.equal(m.summary.pairs,2000);
  assert.ok(m.requests.every((row,i)=>row.peer===2000-i));
  assert.ok(!c.requestText.includes("custom")&&!c.responseText.includes("RESULT"));
});

test("CLI actual single/pair files reopen; the baseline/current check has identical observable status", t => {
  const d=temp(t),a=path.join(__dirname,"../examples/crossed-batch.json"),b=path.join(__dirname,"../examples/second-observation.json");
  const single=path.join(d,"one"),pair=path.join(d,"pair");
  assert.equal(cli("fixture","--out",single,a).status,0);
  const sc=K.loadCase(fs.readFileSync(path.join(single,"case.json"),"utf8"));
  assert.deepEqual(model(sc).summary,model(K.loadCase(fs.readFileSync(a,"utf8"))).summary);
  assert.equal(cli("fixture","--out",pair,"--",a,b).status,0);
  assert.deepEqual(fs.readdirSync(pair).sort(),["baseline.json","current.json"]);
  const out=["baseline.json","current.json"].map(f=>path.join(pair,f));
  for(const flags of [[],["--check"],["--check","--check-order"]]){
    const s=cli("compare","--json",...flags,a,b),c=cli("compare","--json",...flags,...out);
    assert.deepEqual(JSON.parse(c.stdout).summary,JSON.parse(s.stdout).summary);
    assert.equal(c.status,s.status);
  }
  const before=fs.readFileSync(out[0],"utf8");
  assert.equal(cli("fixture","--out",pair,b).status,2);
  assert.equal(fs.readFileSync(out[0],"utf8"),before);
});

test("CLI refusal never echoes source keys, names or paths; no outputs for partially bad pairs", t => {
  const d=temp(t),out=path.join(d,"new"),secret=path.join(d,"SECRET-FILE"),valid=path.join(__dirname,"../examples/crossed-batch.json");
  for(const content of [Buffer.from([0xff]),pack('[{"SECRET":1,"SECRET":2}]','[]'),json({format:"replysplice-report",version:1})]){
    fs.writeFileSync(secret,content);
    const run=cli("fixture","--out",out,valid,secret);
    assert.equal(run.status,2);assert.equal(run.stdout,"");assert.ok(!run.stderr.includes("SECRET"));
    assert.ok(!fs.existsSync(out));
  }
  for(const args of [[],["--out",out],["--out",out,"--unknown"],["--out",out,valid,valid,valid],["--out",out,d]]){
    assert.equal(cli("fixture",...args).status,2);
    assert.ok(!fs.existsSync(out));
  }
  assert.equal(cli("fixture","--help").status,0);
});
