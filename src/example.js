/* Deliberately synthetic, read-only Ethereum JSON-RPC capture. No endpoints. */
(function(r){
  const call=(id,method)=>({jsonrpc:"2.0",id,method});
  const result=(id,value)=>({jsonrpc:"2.0",id,result:value});
  const error=(id,code,message)=>({jsonrpc:"2.0",id,error:{code,message}});
  const packed=(name,q,p)=>({format:"replysplice-case",version:1,name,requestText:JSON.stringify(q,null,2),responseText:JSON.stringify(p,null,2)});
  const demos=[
    packed("The crossed batch",[call(7,"eth_chainId"),call("7","eth_blockNumber"),call("net","net_version"),call(8,"eth_syncing"),call("node","web3_clientVersion"),{jsonrpc:"2.0",method:"demo_tick"}],[result("7","0x1030"),result("node","FixtureNode/1.0"),result(7,"0x1"),error(8,-32601,"Not enabled in this fixture"),result("late",false)]),
    packed("Two calls, one ID",[call("a","eth_chainId"),call("a","eth_blockNumber"),call(21,"eth_syncing")],[result(21,false),result("a","0x1")]),
    packed("Notifications only",[{jsonrpc:"2.0",method:"demo_tick"},{jsonrpc:"2.0",method:"demo_finished",params:[1]}],[])
  ];
  if(typeof module==="object"&&module.exports)module.exports=demos;else r.SpliceExamples=demos;
})(typeof globalThis!=="undefined"?globalThis:this);
