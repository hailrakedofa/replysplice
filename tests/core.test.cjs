const {test}=require("node:test"), a=require("node:assert/strict");
const K=require("../src/core.js"), demos=require("../src/example.js");
const {reconcile:q,report,makeCase,loadCase}=K;
const js=JSON.stringify,R=(id,method="eth_syncing")=>({jsonrpc:"2.0",id,method}),P=(id,result=false)=>({jsonrpc:"2.0",id,result});
const model=(r,s)=>q(js(r),js(s));
test("demo has actual crossed type-sensitive routes",()=>{const x=q(demos[0].requestText,demos[0].responseText);a.deepEqual(x.requests.map(r=>r.peer),[3,1,null,4,2,null]);a.deepEqual(x.summary,{requestCount:6,replyCount:5,pairs:4,reordered:3, faults:1,notifications:1,attention:3});a.deepEqual(x.ledger.map(r=>r.status),["result","result","missing","fault","result","notification","extra"]);});
test("typed strings, empty keys and actual null are not equivalent",()=>{const ids=[7,"7","","__proto__","constructor","null",null,0,"0"];const x=model(ids.map(i=>R(i)),ids.slice().reverse().map(i=>P(i)));a.equal(x.summary.pairs,8);a.equal(x.requests[6].status,"unresolved");a.equal(x.replies[2].status,"unresolved");});
test("keeps arbitrarily large integer ID lexemes distinct and strings escaped",()=>{const x=q('[{"jsonrpc":"2.0","method":"a","id":9007199254740992},{"jsonrpc":"2.0","method":"b","\\u0069d":9007199254740993,"params":["id: 123 or \\"45\\""]}]','[{"jsonrpc":"2.0","id":9007199254740993,"result":null},{"jsonrpc":"2.0","id":9007199254740992,"result":0}]');a.deepEqual(x.requests.map(r=>r.peer),[2,1]);a.equal(report(x).requests[1].id.value,"9007199254740993");});
test("negative zero corresponds to zero; exponent and fractional IDs are explicitly unsupported",()=>{const x=q('[{"jsonrpc":"2.0","method":"x","id":-0},{"jsonrpc":"2.0","method":"y","id":1e2},{"jsonrpc":"2.0","method":"z","id":1.0}]',js([P(0),P(100)]));a.deepEqual(x.requests.map(r=>r.status),["result","unsupported","unsupported"]);a.equal(x.replies[1].status,"extra");});
test("duplicate requests or duplicate replies never generate arbitrary pairs",()=>{const x=model([R(2),R(2),R(3)],[P(2),P(3),P(3)]);a.equal(x.summary.pairs,0);a.ok(x.ledger.every(r=>r.status==="ambiguous"));});
test("notifications need no response; explicit null is not a notification",()=>{const x=q(js([R(undefined),R(null)]),"");a.deepEqual(x.ledger.map(r=>r.status),["notification","unresolved"]);a.equal(x.summary.attention,1);});
test("false, null, empty, 0 and empty arrays are valid result values",()=>{const values=[false,null,"",0,[]];const x=model(values.map((_,i)=>R(i)),values.map((v,i)=>P(i,v)));a.equal(x.summary.pairs,5);});
test("an RPC application error counts as paired and as needing attention",()=>{const x=model([R(1)],[{jsonrpc:"2.0",id:1,error:{code:-32601,message:"no method"}}]);a.equal(x.summary.faults,1);a.equal(x.requests[0].status,"fault");a.equal(x.requests[0].errorCode,"-32601");a.equal(x.summary.pairs,1);});
test("bad structures do not masquerade as clean pairs",()=>{const x=model([R(1),R(2),{...R(3),params:null},null],[{...P(1),error:{}},{jsonrpc:"2.0",id:2,error:{code:"a",message:"bad"}},P(3),{}]);a.deepEqual(x.requests.map(r=>r.status),["invalidPeer","invalidPeer","invalid","invalid"]);a.deepEqual(x.replies.map(r=>r.status),["invalid","invalid","invalidPeer","invalid"]);});
test("malformed and unusual IDs stay unpaired",()=>{const x=model([R(true),R({}),{},2],[[],{jsonrpc:"2.0",result:true}]);a.ok(x.ledger.every(r=>r.status==="invalid"));});
test("structural and operational caps give actionable errors",()=>{for(const [r,p,re] of [["{}","[]",/array/],["[]","[]",/empty/],["[1,]","[]",/invalid JSON/],[js([R(1)]),"{}",/Replies/],["[".repeat(100)+"]".repeat(100),"[]",/nesting/],[" ".repeat(K.MAX_CHARS+1),"[]",/524/],[js(Array(2001).fill(1)),"[]",/2,000/]])a.throws(()=>q(r,p),re);});
test("case is a lossless input container; report omits traffic payloads",()=>{const raw=' [{"jsonrpc":"2.0","id":0,"method":"x","params":["secret-demo"]}]\n';const r='[{"jsonrpc":"2.0","id":0,"result":"hidden-demo"}]';const c=makeCase("  Test  ",raw,r);a.equal(c.name,"Test");a.deepEqual(loadCase(js(c)),c);a.ok(!/secret-demo|hidden-demo/.test(js(report(q(raw,r)))));for(const wrong of ["{}",js(report(q(raw,r))),js({...c,version:99}),js({...c,name:" "}),js({...c,requestText:3})])a.throws(()=>loadCase(wrong));});
test("all 720 permutations preserve identity and symmetric peer indices",()=>{function* permute(xs,ys=[]){if(!xs.length)yield ys;for(let i=0;i<xs.length;i++)yield*permute([...xs.slice(0,i),...xs.slice(i+1)],[...ys,xs[i]]);}const ids=[1,"1","",0,"r","constructor"];let n=0;for(const p of permute(ids)){let x=model(ids.map(i=>R(i)),p.map(i=>P(i)));a.equal(x.summary.pairs,6);for(const row of x.requests){a.equal(x.replies[row.peer-1].peer,row.index);a.equal(x.replies[row.peer-1].id.key,row.id.key);}n++;}a.equal(n,720);});
test("rejects duplicate object names, including escaped equivalents in nested payloads",()=>{
  a.throws(()=>q('[{"jsonrpc":"2.0","method":"x","id":2,"\\u0069d":3}]',"[]"),/repeated object member "id"/);
  a.throws(()=>q(js([R(1)]),'[{"jsonrpc":"2.0","id":1,"result":{"field":1,"field":2}}]'),/Replies: repeated/);
  a.equal(model([R("a:b{}"),R("a:b[]")],[P("a:b[]",{"a:b":{c:":]}"},"a:d":"{:"}),P("a:b{}")]).summary.pairs,2);
});
test("2,000-row permutation keeps last and first ledger entries correct",()=>{
  let ids=Array.from({length:2000},(_,i)=>i);
  let x=model(ids.map(i=>R(i)),ids.slice().reverse().map(i=>P(i)));
  a.equal(x.summary.pairs,2000);a.equal(x.requests[1999].peer,1);a.equal(x.requests[0].peer,2000);
});
test("mixed incomplete and duplicate captures agree with an independent typed-identity oracle",()=>{
  let state=97; const next=n=>{state=(1664525*state+1013904223)>>>0;return state%n;};
  const space=[0,1,2,"0","1","2","","__proto__","-3",-3];
  for(let t=0;t<240;t++){
    let xids=Array.from({length:1+next(18)},()=>space[next(space.length)]);
    let yids=Array.from({length:next(20)},()=>space[next(space.length)]);
    let x=model(xids.map(i=>R(i)),yids.map(i=>P(i)));
    x.requests.forEach((r,i)=>{
      const key=xids[i],xa=xids.filter(k=>k===key).length,ya=yids.filter(k=>k===key).length;
      const use=xa===1&&ya===1;a.equal(r.peer,use?yids.indexOf(key)+1:null);
      a.equal(r.status,xa>1||ya>1?"ambiguous":!ya?"missing":"result");
    });
  }
});
