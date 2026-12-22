(() => {
  "use strict";
  const K=window.SpliceCore, demos=window.SpliceExamples;
  const $=id=>document.getElementById(id), el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;};
  const svg=(tag,attrs)=>{const e=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e;};
  const limit=8, perPage=25, small=(x,n=100)=>x.length>n?x.slice(0,n-1)+"…":x;
  let current=demos[0], model, source="Synthetic example", selected=null, opener=null, filter="all", page=0;
  function say(s){$("status").textContent=s;}
  function token(row){return(row.side==="request"?"q":"r")+row.index;}
  function location(row){return(row.side==="request"?"Request ":"Reply ")+String(row.index).padStart(2,"0");}
  function peerName(row){if(row.side==="request")return row.method!==null?row.method:"Invalid request";if(row.errorCode!==null)return "error "+row.errorCode;
    if(row.status==="result")return "result";if(row.status==="extra")return "unmatched";if(row.status==="ambiguous")return "ambiguous";return K.labels[row.status].toLowerCase();}
  function rowFor(key){if(!key)return null;const i=Number(key.slice(1))-1;return (key[0]==="q"?model.requests:model.replies)[i]||null;}
  function pick(row,button){
    opener=button;selected=token(row);const other=row.peer!==null?(row.side==="request"?"r":"q")+row.peer:null;
    for(const e of document.querySelectorAll("[data-token]")) {
      const active=e.dataset.token===selected||e.dataset.token===other;e.classList.toggle("chosen",active);
      if(e.classList.contains("port")) e.setAttribute("aria-pressed",String(active));
    }
    for (const w of $("wires").children){const active=w.dataset.q===selected||w.dataset.r===selected;w.classList.toggle("sel",active);w.classList.toggle("dim",!active);}
    $("inspector").hidden=false;$("inspect-title").textContent=location(row)+" · "+(row.side==="request" && row.method!==null?small(row.method,150):K.labels[row.status]);
    $("inspect-note").textContent=row.note;
    $("inspect-meta").textContent="ID "+small(K.idLabel(row.id),400)+"  ·  "+row.id.type+(row.peer!==null?"  ·  paired with "+(row.side==="request"?"reply ":"request ")+row.peer:"  ·  no confirmed pair");
    $("inspect-title").focus({preventScroll:true});$("inspector").scrollIntoView({block:"nearest"});
  }
  function clearSelection(focus){
    $("inspector").hidden=true;selected=null;
    for(const e of document.querySelectorAll(".chosen")){e.classList.remove("chosen");if(e.classList.contains("port"))e.setAttribute("aria-pressed","false");}
    for(const w of $("wires").children)w.classList.remove("sel","dim");
    if(focus){if(opener?.isConnected)opener.focus();else $("edit").focus();}opener=null;
  }
  function port(row){
    const right=row.side==="reply", b=el("button","port "+row.status+(right?" right":"")); b.type="button";b.dataset.token=token(row);
    b.setAttribute("aria-pressed","false");const id=K.idLabel(row.id), name=peerName(row);
    b.setAttribute("aria-description",location(row)+": "+small(name,110)+", ID "+small(id,110)+", "+K.labels[row.status]);b.title=location(row)+" · "+small(name,120)+" · "+small(id,80);
    const pos=el("span","pos",String(row.index).padStart(2,"0")),nm=el("span","name",small(name)),tag=el("span","idtag",small(id,64)),pin=el("span","pin");
    b.append(...(right?[pin,tag,nm,pos]:[pos,nm,tag,pin]));b.addEventListener("click",()=>pick(row,b));return b;
  }
  function board(){
    const qs=model.requests.slice(0,limit),rs=model.replies.slice(0,limit),w=$("wires");const h=40*Math.max(qs.length,rs.length,1);
    $("request-list").replaceChildren(...qs.map(port));$("reply-list").replaceChildren(...rs.map(port));
    w.replaceChildren();w.setAttribute("viewBox","0 0 100 "+h);w.setAttribute("height",h);
    if(!rs.length)$("reply-list").append(el("div","empty-r","No replies captured"));
    for(const q of qs){if(q.peer===null||q.peer>limit)continue;const y=40*q.index-20,z=40*q.peer-20;
      const p=svg("path",{d:"M0 "+y+" C40 "+y+" 60 "+z+" 100 "+z,class:"wire "+q.status,"vector-effect":"non-scaling-stroke"});p.dataset.q=token(q);p.dataset.r="r"+q.peer;w.append(p);}
    $("window-note").textContent=model.requests.length>limit||model.replies.length>limit?"First 8 ports per side. The ledger includes every entry.":"Select a port to inspect its route.";
    $("q-count").textContent=String(model.requests.length).padStart(2,"0");$("p-count").textContent=String(model.replies.length).padStart(2,"0");
  }
  function ledger(){
    const term=$("search").value.trim().toLowerCase();let rows=model.ledger.filter(r=>
      (filter==="all"||(filter==="attention"?K.attention(r.status):r.peer!==null))&&
      (!term||[r.method||"",K.idLabel(r.id),K.labels[r.status],location(r)].some(s=>s.toLowerCase().includes(term))));
    const pages=Math.max(1,Math.ceil(rows.length/perPage));page=Math.min(page,pages-1);
    const view=rows.slice(page*perPage,(page+1)*perPage),list=$("ledger-rows");list.replaceChildren();
    $("result-count").textContent=rows.length+" "+(rows.length===1?"entry":"entries");$("pager").hidden=pages===1;
    $("prev").disabled=page===0;$("next").disabled=page===pages-1;$("page-label").textContent=(page+1)+" / "+pages;
    if(!rows.length){list.append(el("p","empty","No entries match this view. Change the filter or search."));return;}
    for(const r of view){
      const b=el("button","entry");b.type="button";b.dataset.token=token(r);
      const loc=(r.side==="request"?"REQ ":"RPL ")+String(r.index).padStart(2,"0")+(r.peer!==null?" → "+String(r.peer).padStart(2,"0"):"");
      const method=r.method===null?(r.side==="request"?"Invalid request":"Reply only"):r.method, id=K.idLabel(r.id);
      b.append(el("span","slot",loc),el("span","method",small(method,140)),el("span","idcell",small(id,140)),el("span","badge "+r.status,K.labels[r.status]),el("span","arrow","↗"));
      b.setAttribute("aria-description",location(r)+": "+small(method,100)+", ID "+small(id,100)+", "+K.labels[r.status]+". Inspect.");
      const sr=rowFor(selected);
      if(selected===token(r)||(sr&&sr.side!==r.side && sr.peer===r.index))b.classList.add("chosen");
      b.addEventListener("click",()=>pick(r,b));list.append(b);
    }
  }
  function commitCase(c,origin){
    const fresh=K.reconcile(c.requestText,c.responseText);
    clearSelection(false);current=c;model=fresh;source=origin;page=0;filter="all";$("search").value="";
    for(const e of document.querySelectorAll("[data-filter]"))e.setAttribute("aria-pressed",String(e.dataset.filter===filter));
    $("board-title").textContent=c.name;$("case-label").textContent=source;
    $("m-pairs").textContent=model.summary.pairs;$("m-reorder").textContent=model.summary.reordered;
    $("m-attn").textContent=model.summary.attention;$("m-note").textContent=model.summary.notifications;
    board();ledger();
  }
  function fill(c){$("case-name").value=c.name;$("req").value=c.requestText;$("res").value=c.responseText;$("editor-error").hidden=true;}
  function openEditor(){fill(current);$("demo").value="";$("editor").showModal();$("case-name").focus();}
  function closeEditor(){$("editor").close();$("edit").focus();}
  function dump(name,obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)+"\n"],{type:"application/json"}));
    const a=el("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);}
  $("edit").onclick=openEditor;$("close-editor").onclick=closeEditor;$("cancel").onclick=closeEditor;
  $("demo").onchange=()=>{const v=$("demo").value;if(v!=="")fill(demos[Number(v)]);};
  $("apply").onclick=()=>{try{const c=K.makeCase($("case-name").value,$("req").value,$("res").value);
    const demo=demos.some(d=>d.name===c.name&&d.requestText===c.requestText&&d.responseText===c.responseText);
    commitCase(c,demo?"Synthetic example":"Local capture");closeEditor();say("Capture analyzed: "+model.summary.pairs+" paired replies.");}
    catch(e){$("editor-error").textContent=e.message;$("editor-error").hidden=false;const field=e.message.startsWith("Replies")?"res":e.message.startsWith("Requests")?"req":"case-name";$(field).focus();}};
  $("clear-inspect").onclick=()=>clearSelection(true);
  $("search").oninput=()=>{page=0;ledger();};
  for(const e of document.querySelectorAll("[data-filter]")) e.onclick=()=>{filter=e.dataset.filter;page=0;for(const f of document.querySelectorAll("[data-filter]"))f.setAttribute("aria-pressed",String(f===e));ledger();};
  $("prev").onclick=()=>{page=Math.max(0,page-1);ledger();};$("next").onclick=()=>{page++;ledger();};
  $("export").onclick=()=>{dump("replysplice-report.json",K.report(model));say("Exported routing report. No params, result bodies or error messages are included.");};
  $("save").onclick=()=>{dump("replysplice-case.json",current);say("Saved the case with both original inputs. Review it before sharing.");};
  $("open").onclick=()=>$("file").click();$("file").onchange=async()=>{const f=$("file").files[0];if(!f)return;try{
    if(f.size>8*1024*1024+8192)throw Error("Case file is too large.");const c=K.loadCase(await f.text());commitCase(c,"Imported case");say("Opened "+c.name+".");}
    catch(e){say("Could not open case: "+e.message);}finally{$("file").value="";}};
  commitCase(current,source);
})();
