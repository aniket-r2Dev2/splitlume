import { LocalRepository, type Snapshot, type Group } from "../../../packages/local-data/src/index.js";
import { IndexedDbStore } from "../../../packages/vault/src/index.js";
import { replaceEntry, removeEntry } from "../../../packages/ledger/src/index.js";
import { csvExport, jsonExport } from "./export.js";
import { startPwa, pwaStatus, checkPwaUpdate } from "./pwa.js";
import type { Tab, ScreenContent } from "./shell.js";
import type {GroupActions} from "./group-views.js";
import {expenseFromForm,settlementFromForm,removable} from "./group-forms.js";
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
// Settings retains its native form until the next migration increment.
function submit(form:HTMLFormElement,label:string,action:()=>Promise<void>){
 const b=el("button",label,"primary");b.type="submit";form.append(b);
 form.addEventListener("submit",e=>{e.preventDefault();void run(action,"Could not save. Check amounts, participants and exact totals, then try again.")});
}
function updateGroup(groupId:string,edit:(g:Group)=>void){return repo.change(d=>{const g=d.groups.find(g=>g.id===groupId);if(!g)throw Error("Group missing");edit(g)})}
const saveFailure="Could not save. Check amounts, participants and exact totals, then try again.";
const groupActions:GroupActions={
 open:id=>{selectedGroup=id;editing=null;message="";navigate()},
 back:()=>{selectedGroup=null;editing=null;navigate()},
 create:name=>void run(()=>repo.change(d=>{d.groups.push({id:crypto.randomUUID(),name,currency:"INR",people:[{...d.profile}],entries:[]})}),"Could not create group. Check its name or unlock again."),
 add:(id,name)=>void run(()=>updateGroup(id,g=>{g.people.push({id:crypto.randomUUID(),name})}),saveFailure),
 remove:(id,person)=>{if(confirm("Remove this participant?"))void run(()=>repo.change(d=>{const g=d.groups.find(g=>g.id===id);if(!g||!removable(g,d.profile.id,person))throw Error("Participant cannot be removed");g.people=g.people.filter(p=>p.id!==person)}))},
 edit:id=>{editing=id;if(id){render();document.querySelector<HTMLInputElement>("#expense-description")?.focus()}else navigate()},
 save:(group,entry,data)=>void run(async()=>{await updateGroup(group,g=>{const expense=expenseFromForm(g,data,entry??crypto.randomUUID());g.entries=entry?replaceEntry(g.entries,expense):[...g.entries,expense]});editing=null},saveFailure),
 settle:(group,data)=>void run(()=>updateGroup(group,g=>{g.entries.push(settlementFromForm(g,data,crypto.randomUUID()))}),saveFailure),
 deleteEntry:(group,entry)=>{if(confirm("Delete this entry? You can undo the change in Settings."))void run(async()=>{await updateGroup(group,g=>{g.entries=removeEntry(g.entries,entry)});editing=null})}
};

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
 let content:ScreenContent;
 if(page==="Overview")content={kind:"overview",snapshot:s};
 else if(page==="Activity")content={kind:"activity",snapshot:s};
 else if(page==="Groups")content={kind:"groups",snapshot:s,selected:selectedGroup,editing,actions:groupActions};
 else{
  const host=el("div");settings(s,host);
  const fragment=document.createDocumentFragment();fragment.append(...host.childNodes);
  content={kind:"legacy",fragment};
 }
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
