import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const deadline=Date.now()+60000;
let target;
while(Date.now()<deadline){try{target=(await (await fetch("http://127.0.0.1:9222/json/list")).json()).find(p=>p.type==="page"&&p.url.includes("/index.html"));if(target)break}catch{}await sleep(200)}
assert.ok(target,"Browser page missing");
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true})});
let id=0;
function cmd(method,params={}){
 const requestId=++id;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{ws.removeEventListener("message",listener);reject(Error("CDP timeout: "+method))},5000);
  function listener(event){const m=JSON.parse(event.data);if(m.id!==requestId)return;clearTimeout(timer);ws.removeEventListener("message",listener);if(m.error||m.result?.exceptionDetails)reject(Error(JSON.stringify(m.error??m.result.exceptionDetails)));else resolve(m.result)}
  ws.addEventListener("message",listener);ws.send(JSON.stringify({id:requestId,method,params}));
 });
}
async function ev(expression){return (await cmd("Runtime.evaluate",{expression,returnByValue:true})).result.value}
async function until(expression){const end=Date.now()+12000;while(Date.now()<end){try{if(await ev(expression))return}catch{}await sleep(150)}throw Error("Timed out: "+expression)}
const heading=text=>"document.querySelector('h1')?.textContent==="+JSON.stringify(text);
const click=text=>ev("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==="+JSON.stringify(text)+").click()");
const fill=(selector,value)=>ev("document.querySelector("+JSON.stringify(selector)+").value="+JSON.stringify(value));
const byLabel=(text,value)=>ev("Array.from(document.querySelectorAll('label')).find(l=>l.firstChild?.textContent==="+JSON.stringify(text)+").querySelector('input').value="+JSON.stringify(value));
const pass="a long browser test passphrase";
try{
 await until(heading("Create your local profile"));
 await cmd("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
 await cmd("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
 assert.equal(await ev("document.activeElement.textContent"),"Skip to content");
 await cmd("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
 await cmd("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
 await until("document.activeElement.id==='main'");
 await fill('input[type=text]',"Browser profile");
 await byLabel("Passphrase",pass);
 await click("Create profile");await until(heading("Overview"));
 assert.equal(await ev("document.querySelector('.shell')?.dataset.renderer"),"react");
 await click("Groups");await until(heading("Groups"));assert.equal(await ev("document.activeElement.id"),"main");
 await fill('input[type=text]',"Weekend trip");await click("Create group");
 await until("document.querySelector('strong')?.textContent==='Weekend trip'");

 await click("Open group");assert.equal(await ev("document.activeElement.id"),"main");
 const has=text=>"document.body.textContent.includes("+JSON.stringify(text)+")";
 await byLabel("Participant name","Alex");await click("Add participant");await until(has("Include Alex"));
 await byLabel("Description","Invalid expense");await byLabel("Total amount (₹)","100.01");
 await byLabel("Paid by Browser profile","90.00");await click("Add expense");await until(has("Could not save."));
 assert.equal(await ev("document.querySelectorAll('.entry').length"),0);
 await byLabel("Description","Dinner");await byLabel("Total amount (₹)","100.01");
 await byLabel("Paid by Browser profile","100.01");
 await click("Add expense");await until(has("Alex pays Browser profile: ₹"));
 const initial=await ev("document.querySelector('.entry strong').textContent");assert.equal(initial,"Dinner");
 await click("Edit expense");await until(has("Save expense"));assert.equal(await ev("document.activeElement.id"),"expense-description");
 await byLabel("Total amount (₹)","120.00");await byLabel("Paid by Browser profile","70.00");await byLabel("Paid by Alex","50.00");
 await byLabel("Share for Browser profile","60.00");await byLabel("Share for Alex","60.00");
 await click("Save expense");await until(has("Alex pays Browser profile: ₹10.00"));
 await byLabel("Settlement amount (₹)","4.00");await click("Record settlement");await until(has("Alex pays Browser profile: ₹6.00"));
 await byLabel("Settlement amount (₹)","6.00");await click("Record settlement");await until(has("Everyone is settled up."));
 for(const width of [320,390,1440]){
  await cmd("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:false});
  assert.ok(await ev("document.documentElement.scrollWidth<=innerWidth"),"Expense form overflow at "+width);
 }
 await click("Back to groups");
 for(const width of [320,375,390,768,1440]){
  await cmd("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:false});
  assert.ok(await ev("document.documentElement.scrollWidth<=innerWidth"),"Horizontal overflow at "+width);
  assert.equal(await ev("getComputedStyle(document.querySelector('nav')).position"),width<=700?"fixed":"static");
 }
 for(const theme of ["light","dark"]){
  await cmd("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:theme}]});
  assert.equal(await ev("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()"),theme==="dark"?"#111816":"#fafaf9");
 }
 await click("Lock vault");await until(heading("Welcome back"));
 assert.ok(await ev("!document.body.textContent.includes('Weekend trip')"));
 await byLabel("Passphrase","incorrect test passphrase");await click("Unlock");
 await until("document.querySelector('[role=alert]')?.textContent.includes('Cannot unlock')");assert.equal(await ev("document.activeElement.getAttribute('role')"),"alert");
 await byLabel("Passphrase",pass);await click("Unlock");await until(heading("Overview"));
 await click("Groups");await until("document.querySelector('strong')?.textContent==='Weekend trip'");
 await cmd("Page.reload");await until(heading("Welcome back"));
 await byLabel("Passphrase",pass);await click("Unlock");await until(heading("Overview"));
 await click("Groups");await until("document.querySelector('strong')?.textContent==='Weekend trip'");
 await click("Open group");await until(has("Everyone is settled up."));
 await click("Settings");await until(heading("Settings"));await click("Undo last change");
 await until("!document.querySelector('button:disabled')");await click("Groups");await click("Open group");await until(has("Alex pays Browser profile: ₹6.00"));
 assert.ok(await ev("Array.from(document.querySelectorAll('input')).every(i=>i.labels.length>0)"));
 await cmd("Page.enable");
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{ws.removeEventListener("message",listener);reject(Error("Delete confirmation missing"))},5000);
  function listener(event){const m=JSON.parse(event.data);if(m.method!=="Page.javascriptDialogOpening")return;clearTimeout(timer);ws.removeEventListener("message",listener);cmd("Page.handleJavaScriptDialog",{accept:true}).then(resolve,reject)}
  ws.addEventListener("message",listener);
  ev("setTimeout(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Delete entry').click(),0)").catch(reject);
 });
 await until("document.querySelectorAll('.entry').length===1");
 await click("Settings");await click("Undo last change");await until("!document.querySelector('button:disabled')");
 await click("Groups");await click("Open group");await until("document.querySelectorAll('.entry').length===2");
 assert.ok(await ev("Array.from(document.querySelectorAll('input,select')).every(i=>i.labels.length>0)"));

 await click("Settings");
 await byLabel("Profile name","Renamed profile");await click("Save profile name");await until(has("Renamed profile"));
 await ev("window.downloads=[];const original=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{window.downloads.push(b.text());return original(b)};HTMLAnchorElement.prototype.click=function(){}");
 await click("Download encrypted backup");await until("window.downloads.length===1");
 async function acceptDownload(text){
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{ws.removeEventListener("message",listener);reject(Error("Export confirmation missing"))},5000);
   function listener(event){const m=JSON.parse(event.data);if(m.method!=="Page.javascriptDialogOpening")return;clearTimeout(timer);ws.removeEventListener("message",listener);cmd("Page.handleJavaScriptDialog",{accept:true}).then(resolve,reject)}
   ws.addEventListener("message",listener);ev("setTimeout(()=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent==="+JSON.stringify(text)+").click(),0)").catch(reject);
  });
 }
 await until("!document.querySelector('button:disabled')");
 await acceptDownload("Export JSON");await until("window.downloads.length===2");await until("!document.querySelector('button:disabled')");
 await acceptDownload("Export CSV");await until("window.downloads.length===3");await until("!document.querySelector('button:disabled')");
 const outputs=(await cmd("Runtime.evaluate",{expression:"Promise.all(window.downloads)",awaitPromise:true,returnByValue:true})).result.value;
 assert.ok(!outputs[0].includes("Renamed profile"));assert.equal(JSON.parse(outputs[1]).snapshot.profile.name,"Renamed profile");assert.ok(outputs[2].includes("amount_minor"));
 async function selectBackup(raw){
  await ev("(()=>{const dt=new DataTransfer();dt.items.add(new File(["+JSON.stringify(raw)+"],'backup.json',{type:'application/json'}));document.querySelector('input[type=file]').files=dt.files})()");
 }
 await selectBackup(outputs[0]);await byLabel("Backup passphrase","incorrect test passphrase");
 await ev("Array.from(document.querySelectorAll('label')).find(l=>l.textContent==='Replace existing local data').querySelector('input').checked=true");
 await click("Restore backup");await until(has("Restore failed."));assert.ok(await ev(has("Renamed profile")));
 await byLabel("Profile name","Newer profile");await click("Save profile name");await until(has("Newer profile"));
 await selectBackup(outputs[0]);await byLabel("Backup passphrase",pass);await ev("Array.from(document.querySelectorAll('label')).find(l=>l.textContent==='Replace existing local data').querySelector('input').checked=true");
 await click("Restore backup");await until(heading("Welcome back"));
 await byLabel("Passphrase",pass);await click("Unlock");await until(has("Welcome, Renamed profile"));
 await click("Settings");await byLabel("Current passphrase",pass);await byLabel("Type DELETE to confirm","NO");await click("Delete local data");await until(has("Deletion failed."));
 await byLabel("Current passphrase",pass);await byLabel("Type DELETE to confirm","DELETE");await click("Delete local data");await until(heading("Create your local profile"));
 await selectBackup(outputs[0]);await byLabel("Backup passphrase",pass);await click("Restore backup");await until(heading("Welcome back"));
 await byLabel("Passphrase",pass);await click("Unlock");await until(has("Welcome, Renamed profile"));
 await cmd("Page.reload");await until(heading("Welcome back"));

 await until("!!navigator.serviceWorker.controller");
 const cached=(await cmd("Runtime.evaluate",{expression:"(async()=>{const keys=await caches.keys();const cache=await caches.open(keys.find(k=>k.startsWith('splitlume-shell:')));return (await cache.keys()).map(r=>new URL(r.url).pathname)})()",awaitPromise:true,returnByValue:true})).result.value;
 assert.ok(cached.includes("/index.html"));assert.ok(cached.includes("/modules/apps/web/src/main.js"));
 assert.ok(cached.every(p=>/^\/(?:index\.html|style\.css|manifest\.webmanifest|brand\.svg|icon-(?:192|512|maskable)\.png|modules\/.+\.js)$/.test(p)));
 await cmd("Network.enable");
 await cmd("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await cmd("Page.reload");await until(heading("Welcome back"));
 await byLabel("Passphrase",pass);await click("Unlock");await until(has("Welcome, Renamed profile"));
 assert.equal(await ev("document.querySelector('.shell')?.dataset.renderer"),"react");
 await click("Groups");await click("Open group");await until(has("Alex pays Renamed profile: ₹6.00"));
 await byLabel("Settlement amount (₹)","6.00");await click("Record settlement");await until(has("Everyone is settled up."));
 await cmd("Page.reload");await until(heading("Welcome back"));
 await byLabel("Passphrase",pass);await click("Unlock");await until(heading("Overview"));
 await click("Groups");await click("Open group");await until(has("Everyone is settled up."));
 await cmd("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});

 // A real response must enforce CSP; DOM insertion of inline script must fail.
 const headers=await fetch("http://127.0.0.1:8765/index.html").then(r=>r.headers);
 const assetUrl="http://127.0.0.1:8765/modules/apps/web/src/main.js";
 const compressed=await fetch(assetUrl,{headers:{"Accept-Encoding":"gzip"}});
 const identity=await fetch(assetUrl,{headers:{"Accept-Encoding":"identity"}});
 assert.equal(compressed.headers.get("content-encoding"),"gzip");
 assert.equal(identity.headers.get("content-encoding"),null);
 assert.equal(compressed.headers.get("vary"),"Accept-Encoding");
 assert.deepEqual(new Uint8Array(await compressed.arrayBuffer()),new Uint8Array(await identity.arrayBuffer()),"Negotiated compression must preserve decoded asset bytes");
 assert.match(headers.get("content-security-policy"),/default-src 'none'/);
 assert.equal(headers.get("x-frame-options"),"DENY");
 assert.equal(await fetch("http://127.0.0.1:8765/sw.js").then(r=>r.headers.get("cache-control")),"no-store");
 await ev("window.inlineExecuted=false;const s=document.createElement('script');s.textContent='window.inlineExecuted=true';document.body.append(s);s.remove()");
 assert.equal(await ev("window.inlineExecuted"),false);
 // Simulate an incomplete deployment: a new worker declares a mismatched digest.
 const {readFile,writeFile}=await import("node:fs/promises");
 const originalWorker=await readFile("dist/sw.js","utf8");
 const originalCss=await readFile("dist/style.css","utf8");
 const originalRelease=JSON.parse(originalWorker.match(/^const RELEASE=(.+);$/m)[1]);
 const originalCache="splitlume-shell:/:"+originalRelease;
 const candidate=originalWorker.replace(/^const RELEASE=.+;$/m,'const RELEASE="ci-update-candidate";');
 async function registrationState(){
  return (await cmd("Runtime.evaluate",{expression:"(async()=>{const r=await navigator.serviceWorker.getRegistration();return {waiting:!!r.waiting,installing:!!r.installing,keys:await caches.keys()}})()",awaitPromise:true,returnByValue:true})).result.value;
 }
 async function waitState(predicate){
  const end=Date.now()+20000;while(Date.now()<end){const state=await registrationState();if(predicate(state))return state;await sleep(200)}throw Error("Service worker lifecycle timeout");
 }
 async function update(){
  await cmd("Runtime.evaluate",{expression:"(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()})()",awaitPromise:true,returnByValue:true});
 }
 try{
  await writeFile("dist/style.css",originalCss+"\n/* intentionally mismatched test asset */\n");
  await writeFile("dist/sw.js",candidate);
  await ev("window.updateStates=[];navigator.serviceWorker.getRegistration().then(r=>r.addEventListener('updatefound',()=>{const w=r.installing;w.addEventListener('statechange',()=>window.updateStates.push(w.state))}))");
  await update();
  await until("window.updateStates.includes('redundant')");
  const rejected=await waitState(s=>!s.installing&&!s.waiting&&!s.keys.includes("splitlume-shell:/:ci-update-candidate"));
  assert.ok(rejected.keys.includes(originalCache),"Active release must survive rejected update");
  await writeFile("dist/style.css",originalCss);
  await writeFile("dist/sw.js",candidate.replace('ci-update-candidate','ci-update-valid'));
  await update();
  const waiting=await waitState(s=>s.waiting&&s.keys.includes("splitlume-shell:/:ci-update-valid"));
  assert.ok(waiting.keys.includes(originalCache),"Old cache must survive while controlled tab is open");
  await cmd("Page.navigate",{url:"about:blank"});
  await sleep(1200);
  await cmd("Page.navigate",{url:"http://127.0.0.1:8765/index.html"});
  await until(heading("Welcome back"));
  await waitState(s=>!s.waiting&&s.keys.includes("splitlume-shell:/:ci-update-valid")&&!s.keys.includes(originalCache));
  await byLabel("Passphrase",pass);await click("Unlock");await until(heading("Overview"));
  await click("Groups");await click("Open group");await until(has("Everyone is settled up."));
  console.log("PASS: CSP blocks inline scripts; failed update retains active cache; valid update waits, activates and preserves encrypted data");
 }finally{
  await writeFile("dist/sw.js",originalWorker);await writeFile("dist/style.css",originalCss);
 }
 console.log("PASS: offline reload, unlock, settlement and persistent encrypted data; only static assets cached");
 console.log("PASS: data export, authenticated deletion and recovery; onboarding, unlock failure, lock, reload, group persistence, expenses, multiple payers, exact splits, settlements, undo, five responsive widths and system themes");
}finally{ws.close()}
