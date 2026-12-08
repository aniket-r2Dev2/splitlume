import { LocalRepository, type Snapshot, type Group } from "../../../packages/local-data/src/index.js";
import { IndexedDbStore } from "../../../packages/vault/src/index.js";
import { balances, equalSplit, simplify, replaceEntry, removeEntry, type Expense, type Allocation } from "../../../packages/ledger/src/index.js";
import { csvExport, jsonExport } from "./export.js";
import { startPwa, pwaStatus, checkPwaUpdate } from "./pwa.js";
import type { Tab } from "./shell.js";
const root=document.querySelector<HTMLDivElement>("#app")!;
let shell:typeof import("./shell.js")|undefined;
async function ensureShell(){shell??=await import("./shell.js")}
function mountLegacy(main:HTMLElement){shell?.disposeShell();root.replaceChildren(main)}
let store:IndexedDbStore;
let repo:LocalRepository;
let exists=false;
let busy=false;
let page:Tab="Overview";
let selectedGroup:string|null=null;
let editing:string|null=null;
let message="";
function el<K extends keyof HTMLElementTagNameMap>(tag:K, text="",cls=""):HTMLElementTagNameMap[K]{
  const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;
}
function button(text:string, action:()=>void, primary=false):HTMLButtonElement{
  const b=el("button",text,primary?"primary":"");b.type="button";b.addEventListener("click",action);return b;
}
function brand(){const b=el("div","","brand");const img=el("img");img.src="./brand.svg";img.alt="";b.append(img,el("span","splitlume"));return b}
function field(label:string,type:string,autocomplete:string){const l=el("label",label);const i=el("input");i.type=type;i.required=true;i.setAttribute("autocomplete",autocomplete);i.maxLength=type==="password"?1024:120;l.append(i);return {l,i}}
function errorBox(){const n=el("p",message,"error");n.setAttribute("role","alert");n.tabIndex=-1;return n}
function focusMain(){document.querySelector<HTMLElement>("#main")?.focus()}
function navigate(){render();focusMain()}
async function run(action:()=>Promise<void>,failure="Operation failed. Please try again."){
 if(busy)return;busy=true;message="";root.setAttribute("aria-busy","true");root.querySelectorAll("button,input,select").forEach(n=>{(n as HTMLButtonElement|HTMLInputElement|HTMLSelectElement).disabled=true});
 try{await action()}catch{message=failure}
 finally{busy=false;root.removeAttribute("aria-busy");try{exists=(await store.read())!==null}catch{/* keep last known state */}render();if(message)root.querySelector<HTMLElement>("[role=alert]")?.focus();else focusMain()}
}
function auth(){
 const main=el("main","","auth");main.id="main";main.tabIndex=-1;
 const panel=el("section","","panel");panel.append(brand(),el("h1",exists?"Welcome back":"Create your local profile"),el("p",exists?"Unlock your encrypted data on this device.":"Split expenses. Keep life simple.","muted"));
 const form=el("form","","form");const name=field("Your name","text","name");const pass=field("Passphrase","password",exists?"current-password":"new-password");pass.i.minLength=12;
 if(!exists)form.append(name.l);form.append(pass.l);
 const submit=el("button",exists?"Unlock":"Create profile","primary");submit.type="submit";form.append(submit);
 form.addEventListener("submit",e=>{e.preventDefault();const secret=pass.i.value;const display=name.i.value.trim();pass.i.value="";
  void run(async()=>{await ensureShell();if(exists)await repo.unlock(secret);else {await repo.create(secret,display);exists=true}page="Overview"},exists?"Cannot unlock. Check your passphrase and try again.":"Could not create profile. Use a valid name and passphrase.");});
 panel.append(form,errorBox(),el("p","Your data is encrypted on this device. No online account is required. Keep your passphrase and encrypted backups safe; there is no remote recovery.","hint muted"));panel.append(restoreForm());main.append(panel);mountLegacy(main);
}
function totals(s:Snapshot){
 const result=new Map<string,{owed:bigint;owes:bigint}>();
 for(const group of s.groups){const b=balances(group.people.map(p=>p.id),group.entries).get(s.profile.id)??0;const t=result.get(group.currency)??{owed:0n,owes:0n};if(b>0)t.owed+=BigInt(b);else t.owes-=BigInt(b);result.set(group.currency,t)}
 return result;
}
function format(n:bigint,currency:string){
 // Exact minor units; group currency exponent registry is not implemented yet.
 if(currency==="INR"){const magnitude=n<0n?-n:n;return (n<0n?"−":"")+"₹"+(magnitude/100n).toLocaleString("en-IN")+"."+String(magnitude%100n).padStart(2,"0")}
 return currency+" "+n.toLocaleString()+" minor units";
}
function dashboard(s:Snapshot,main:HTMLElement){
 main.append(el("p","Welcome, "+s.profile.name,"muted"));
 const cards=el("div","","cards");
 const t=totals(s);
 if(!t.size){const c=el("section","","panel");c.append(el("h2","Your balances"),el("p","No balances yet. Create a group to begin.","muted"));cards.append(c)}
 for(const [currency,b] of t){const c=el("section","","panel");c.append(el("h2",currency+" balance"),el("p",format(b.owed-b.owes,currency),"metric"),el("p","You are owed: "+format(b.owed,currency)),el("p","You owe: "+format(b.owes,currency)));cards.append(c)}
 main.append(cards);
}
function groups(s:Snapshot,main:HTMLElement){
 const selected=s.groups.find(g=>g.id===selectedGroup);if(selected){groupDetail(selected,s,main);return}
 const list=el("section","","panel");list.append(el("h2","Your groups"));
 for(const g of s.groups){const row=el("div","","group");row.append(el("strong",g.name),el("span",g.people.length+" members · "+g.entries.length+" entries","muted"));const open=button("Open group",()=>{selectedGroup=g.id;editing=null;message="";navigate()});open.setAttribute("aria-label","Open group: "+g.name);row.append(open);list.append(row)}
 if(!s.groups.length)list.append(el("p","No groups yet.","muted"));
 const form=el("form","","form");const n=field("Group name","text","off");const submit=el("button","Create group","primary");submit.type="submit";form.append(n.l,submit);
 form.addEventListener("submit",e=>{e.preventDefault();const name=n.i.value.trim();void run(()=>repo.change(d=>{d.groups.push({id:crypto.randomUUID(),name,currency:"INR",people:[{...d.profile}],entries:[]})}),"Could not create group. Check its name or unlock again.")});
 list.append(form);main.append(list);
}

function moneyInput(label:string,initial=""){const f=field(label,"text","off");f.i.inputMode="decimal";f.i.value=initial;return f}
function minor(text:string,allowZero=false):number{
 const t=text.trim();if(!t&&allowZero)return 0;
 if(!/^\d{1,14}(?:\.\d{1,2})?$/.test(t))throw Error("Enter a valid INR amount with at most two decimal places.");
 const [whole,fraction=""]=t.split(".");const n=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,"0"));
 if(n>BigInt(Number.MAX_SAFE_INTEGER)||(!allowZero&&n===0n))throw Error("Amount outside supported range.");
 return Number(n);
}
function decimal(n:number){return (BigInt(n)/100n).toString()+"."+String(BigInt(n)%100n).padStart(2,"0")}
function choose(label:string,people:Group["people"]){const l=el("label",label);const i=el("select");for(const p of people){const o=el("option",p.name);o.value=p.id;i.append(o)}l.append(i);return {l,i}}
function submit(form:HTMLFormElement,label:string,action:()=>Promise<void>){
 const b=el("button",label,"primary");b.type="submit";form.append(b);
 form.addEventListener("submit",e=>{e.preventDefault();void run(action,"Could not save. Check amounts, participants and exact totals, then try again.")});
}
function updateGroup(groupId:string,edit:(g:Group)=>void){return repo.change(d=>{const g=d.groups.find(g=>g.id===groupId);if(!g)throw Error("Group missing");edit(g)})}
function groupDetail(g:Group,s:Snapshot,main:HTMLElement){
 const byName=(id:string)=>g.people.find(p=>p.id===id)?.name??"Unknown participant";
 main.append(button("Back to groups",()=>{selectedGroup=null;editing=null;navigate()}),el("h2",g.name));
 const current=balances(g.people.map(p=>p.id),g.entries);
 const members=el("section","","panel");members.append(el("h2","Participants"));
 for(const p of g.people){
  const row=el("div","","group");row.append(el("span",p.name+(p.id===s.profile.id?" (you)":"")),el("strong",format(BigInt(current.get(p.id)??0),g.currency)));
  if(p.id!==s.profile.id&&!g.entries.some(e=>e.kind==="expense"?[...e.payers,...e.shares].some(a=>a.personId===p.id):e.from===p.id||e.to===p.id)){
   row.append(button("Remove "+p.name,()=>{if(confirm("Remove this participant?"))void run(()=>updateGroup(g.id,d=>{d.people=d.people.filter(x=>x.id!==p.id)}))}));
  }members.append(row)
 }
 const add=el("form","","form");const name=field("Participant name","text","off");add.append(name.l);
 submit(add,"Add participant",()=>updateGroup(g.id,d=>{d.people.push({id:crypto.randomUUID(),name:name.i.value.trim()})}));members.append(add);main.append(members);
 if(g.currency!=="INR"){main.append(el("p","Expense entry is currently available for INR groups only.","notice"));return}
 const edit=g.entries.find((e):e is Expense=>e.id===editing&&e.kind==="expense");
 const form=el("form","","panel");form.append(el("h2",edit?"Edit expense":"Add expense"));
 const desc=field("Description","text","off");desc.i.id="expense-description";desc.i.value=edit?.description??"";
 const date=field("Expense date","date","off");const now=new Date();date.i.value=edit?.date??(now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0"));
 const total=moneyInput("Total amount (₹)",edit?decimal(edit.amount):"");form.append(desc.l,date.l,total.l);
 const payerFields=g.people.map(p=>({p,...moneyInput("Paid by "+p.name,edit?decimal(edit.payers.find(a=>a.personId===p.id)?.amount??0):"")}));
 const payerSet=el("fieldset");payerSet.append(el("legend","Amounts paid"),el("p","Payments must equal the total amount.","muted"));for(const a of payerFields)payerSet.append(a.l);form.append(payerSet);
 const mode=el("label","Split method");const select=el("select");for(const [value,text] of [["equal","Equal split"],["exact","Custom amounts"]]){const opt=el("option",text);opt.value=value!;select.append(opt)}select.value=edit?"exact":"equal";mode.append(select);form.append(mode);
 const shareSet=el("fieldset");shareSet.append(el("legend","Participants and shares"));
 const shareFields=g.people.map(p=>{
  const checked=el("input");checked.type="checkbox";checked.checked=edit?edit.shares.some(a=>a.personId===p.id):true;
  const label=el("label","Include "+p.name,"check");label.prepend(checked);
  const amount=moneyInput("Share for "+p.name,edit?decimal(edit.shares.find(a=>a.personId===p.id)?.amount??0):"");
  shareSet.append(label,amount.l);return {p,checked,amount};
 });
 function sync(){for(const a of shareFields){a.amount.l.hidden=select.value!=="exact"||!a.checked.checked;a.amount.i.disabled=a.amount.l.hidden;a.amount.i.required=!a.amount.l.hidden}}
 select.addEventListener("change",sync);for(const a of shareFields)a.checked.addEventListener("change",sync);sync();
 // Zero or blank payer inputs are optional; the ledger validates the sum.
 for(const p of payerFields)p.i.required=false;
 form.append(shareSet);
 submit(form,edit?"Save expense":"Add expense",async()=>{
  const amount=minor(total.i.value);const payers:Allocation[]=payerFields.map(a=>({personId:a.p.id,amount:minor(a.i.value,true)})).filter(a=>a.amount>0);
  const chosen=shareFields.filter(a=>a.checked.checked);
  const shares=select.value==="equal"?equalSplit(amount,chosen.map(a=>a.p.id)):chosen.map(a=>({personId:a.p.id,amount:minor(a.amount.i.value,true)}));
  const entry:Expense={kind:"expense",id:edit?.id??crypto.randomUUID(),description:desc.i.value.trim(),date:date.i.value,amount,payers,shares};
  await updateGroup(g.id,d=>{d.entries=edit?replaceEntry(d.entries,entry):[...d.entries,entry]});editing=null;
 });
 if(edit)form.append(button("Cancel edit",()=>{editing=null;navigate()}));main.append(form);
 const transfers=el("section","","panel");transfers.append(el("h2","Suggested repayments"));
 const suggestions=simplify(current);
 if(!suggestions.length)transfers.append(el("p","Everyone is settled up.","muted"));
 for(const t of suggestions)transfers.append(el("p",byName(t.from)+" pays "+byName(t.to)+": "+format(BigInt(t.amount),g.currency)));
 if(g.people.length>=2){
  const settle=el("form","","form");const from=choose("Paid by",g.people);const to=choose("Paid to",g.people);const amount=moneyInput("Settlement amount (₹)");
  if(suggestions[0]){from.i.value=suggestions[0].from;to.i.value=suggestions[0].to;amount.i.value=decimal(suggestions[0].amount)}
  else to.i.selectedIndex=1;
  settle.append(from.l,to.l,amount.l);
  submit(settle,"Record settlement",()=>updateGroup(g.id,d=>{d.entries.push({kind:"settlement",id:crypto.randomUUID(),from:from.i.value,to:to.i.value,amount:minor(amount.i.value)})}));
  transfers.append(settle);
 }main.append(transfers);
 const entries=el("section","","panel");entries.append(el("h2","Group entries"));
 if(!g.entries.length)entries.append(el("p","No entries yet.","muted"));
 for(const e of g.entries){
  const row=el("div","","entry");row.append(el("strong",e.kind==="expense"?(e.description??"Expense"):"Settlement"),el("p",format(BigInt(e.amount),g.currency)));
  if(e.kind==="expense"){if(e.date)row.append(el("small",e.date));row.append(el("small","Paid: "+e.payers.map(a=>byName(a.personId)+" "+format(BigInt(a.amount),g.currency)).join(", ")),el("small","Shares: "+e.shares.map(a=>byName(a.personId)+" "+format(BigInt(a.amount),g.currency)).join(", ")));const editButton=button("Edit expense",()=>{editing=e.id;render();document.querySelector<HTMLInputElement>("#expense-description")?.focus()});editButton.setAttribute("aria-label","Edit expense: "+(e.description??"Expense"));row.append(editButton)}
  else row.append(el("small",byName(e.from)+" paid "+byName(e.to)));
  const remove=button("Delete entry",()=>{if(confirm("Delete this entry? You can undo the change in Settings."))void run(async()=>{await updateGroup(g.id,d=>{d.entries=removeEntry(d.entries,e.id)});editing=null})});remove.setAttribute("aria-label","Delete entry: "+(e.kind==="expense"?e.description??"Expense":"Settlement"));row.append(remove);entries.append(row)
 }main.append(entries);
}

function activity(s:Snapshot,main:HTMLElement){
 const section=el("section","","panel");section.append(el("h2","Ledger entries"));
 let count=0;for(const g of s.groups)for(const entry of g.entries){count++;section.append(el("p",g.name+" · "+(entry.kind==="expense"?entry.description??"Expense":"Settlement")+" · "+format(BigInt(entry.amount),g.currency)))}
 if(!count)section.append(el("p","No recorded entries yet.","muted"));main.append(section);
}
function download(name:string,raw:string,type:string){
 const url=URL.createObjectURL(new Blob([raw],{type}));const a=el("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function restoreForm(){
 const form=el("form","","form");form.append(el("h2","Restore encrypted backup"),el("p","Restoring replaces existing data, including undo history. Keep an independent backup first.","muted"));
 const file=field("Encrypted backup file","file","off");file.i.accept=".json,application/json";
 const secret=field("Backup passphrase","password","current-password");secret.i.minLength=12;
 form.append(file.l,secret.l);
 const consent=el("input");consent.type="checkbox";const label=el("label","Replace existing local data","check");label.prepend(consent);if(exists){consent.required=true;form.append(label)}
 const b=el("button","Restore backup","primary");b.type="submit";form.append(b);
 form.addEventListener("submit",e=>{
  e.preventDefault();const selected=file.i.files?.[0];const pass=secret.i.value;secret.i.value="";
  const overwrite=exists&&consent.checked;
  void run(async()=>{
   if(!selected||selected.size>12*1024*1024)throw Error("Invalid backup file");
   await repo.restore(await selected.text(),pass,overwrite);exists=true;page="Overview";message="Backup restored. Unlock with its passphrase.";
  },"Restore failed. Check the backup, passphrase and overwrite confirmation. Existing data was not replaced by an invalid backup.");
 });return form;
}
function settings(s:Snapshot,main:HTMLElement){
 const section=el("section","","panel");section.append(el("h2","Local profile"),el("p",s.profile.name),el("p","Theme follows your system. The vault locks after five minutes of inactivity.","muted"));
 section.append(button("Download encrypted backup",()=>void run(async()=>{const raw=await repo.backup();const url=URL.createObjectURL(new Blob([raw],{type:"application/json"}));const a=el("a");a.href=url;a.download="splitlume-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})),button("Undo last change",()=>void run(()=>repo.undo(),"Nothing to undo, or vault is locked.")));
 const rename=el("form","","form");const n=field("Profile name","text","name");n.i.value=s.profile.name;rename.append(n.l);submit(rename,"Save profile name",()=>repo.renameProfile(n.i.value.trim()));section.append(rename);
 const data=el("section","","panel");data.append(el("h2","Data portability"),el("p","JSON and CSV exports are unencrypted and contain private financial information. CSV has one row per allocation; do not sum the repeated entry totals. Encrypted backups include undo history.","notice"));
 for(const [name,make,type] of [["JSON",jsonExport,"application/json"],["CSV",csvExport,"text/csv"]] as const){
  data.append(button("Export "+name,()=>{if(confirm("Export unencrypted private financial data?"))void run(async()=>download("splitlume-export."+name.toLowerCase(),make(repo.current()),type))}));
 }
 data.append(restoreForm());
 const offline=el("section","","panel");offline.append(el("h2","Offline access"));const status=el("p",pwaStatus(),"muted");status.id="offline-status";status.setAttribute("role","status");offline.append(status,el("p","After initial setup, your expenses remain available without internet. Install using your browser menu where supported. Updates activate after all app tabs close.","muted"),button("Check for app update",()=>void run(()=>checkPwaUpdate(),"Could not check for updates. Reconnect and try again.")));
 const privacy=el("section","","panel");privacy.append(el("h2","Privacy and device storage"),el("p","Browser storage can be cleared or evicted. Back up regularly. Persistent storage is subject to browser approval.","muted"));
 privacy.append(button("Request persistent storage",()=>void run(async()=>{
  if(!navigator.storage?.persist)throw Error("Unsupported");
  message=await navigator.storage.persist()?"Persistent storage granted.":"Persistent storage was not granted. Keep backups.";
 },"Persistent storage is unavailable in this browser.")));
 const erase=el("form","","form");erase.append(el("h2","Delete local data"),el("p","Removes the encrypted vault and undo history from this browser. This cannot be undone here. It does not remove downloaded backups or guarantee forensic erasure.","notice"));
 const password=field("Current passphrase","password","current-password");const phrase=field("Type DELETE to confirm","text","off");
 erase.append(password.l,phrase.l);
 const remove=el("button","Delete local data");remove.type="submit";erase.append(remove);
 erase.addEventListener("submit",e=>{e.preventDefault();const pass=password.i.value;password.i.value="";const confirmed=phrase.i.value==="DELETE";void run(async()=>{
  if(!confirmed)throw Error("Confirmation required");await repo.erase(pass);exists=false;page="Overview";message="Local vault deleted.";
 },"Deletion failed. Check your passphrase and type DELETE exactly.")});
 privacy.append(erase);main.append(section,data,offline,privacy);
}
function render(){
 if(!repo.unlocked){selectedGroup=null;editing=null;auth();return}
 const s=repo.current();
 const content=document.createDocumentFragment();
 // Existing native form workflows remain isolated until their React migration.
 const host=el("div");
 if(page==="Overview")dashboard(s,host);else if(page==="Groups")groups(s,host);else if(page==="Activity")activity(s,host);else settings(s,host);
 content.append(...host.childNodes);
 shell!.mountShell({page,message,content,onNavigate:tab=>{page=tab;selectedGroup=null;editing=null;message="";navigate()},onLock:()=>{repo.lock();selectedGroup=null;editing=null;message="";navigate()}});

}
async function start(){
 try{
 store=await IndexedDbStore.connect();repo=new LocalRepository(store);exists=(await store.read())!==null;render();
 for(const event of ["pointerdown","keydown"])document.addEventListener(event,()=>repo.touch(),{passive:true});
 // Poll only the lock flag: reading a snapshot would extend idle time.
 setInterval(()=>{if(!repo.unlocked&&root.querySelector(".shell")&&!busy){message="Vault locked after inactivity.";navigate()}},250);
 window.addEventListener("pagehide",()=>repo.lock());
 window.addEventListener("pageshow",e=>{if(e.persisted){repo.lock();render()}});
 }catch{const main=el("main");main.id="main";main.tabIndex=-1;main.append(el("h1","Storage unavailable"),el("p","Use a supported browser on HTTPS or localhost with local storage enabled."));mountLegacy(main)}
}
window.addEventListener("splitlume-pwa-status",()=>{const status=document.querySelector("#offline-status");if(status)status.textContent=pwaStatus()});
// Render the local profile before competing with its first paint for cache installation.
void start().then(()=>{
 const prepare=()=>{if("requestIdleCallback" in window)window.requestIdleCallback(()=>void startPwa(),{timeout:1000});else void startPwa()};
 if(document.readyState==="complete")prepare();else window.addEventListener("load",prepare,{once:true});
});
