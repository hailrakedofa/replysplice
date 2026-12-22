const fs=require("node:fs"), path=require("node:path");const root=path.resolve(__dirname,".."), read=f=>fs.readFileSync(path.join(root,f),"utf8");
let html=read("src/shell.html");for(const [token,file] of Object.entries({CSS:"theme.css",CORE:"core.js",DEMO:"example.js",APP:"app.js"})){
  const tag="/*@@"+token+"@@*/";if(!html.includes(tag))throw Error("Missing build slot "+tag);html=html.replace(tag,()=>read("src/"+file).trim());}
const demo=JSON.stringify(require("../src/example.js")[0],null,2)+"\n";
for(const [file,body] of [["index.html",html],["examples/crossed-batch.json",demo]]){
 if(process.argv.includes("--check")){if(read(file)!==body)throw Error(file+" is stale; run npm run build.");}
 else fs.writeFileSync(path.join(root,file),body);}
console.log((process.argv.includes("--check")?"Verified":"Built")+" index.html and crossed-batch.json");
