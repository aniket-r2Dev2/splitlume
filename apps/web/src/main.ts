import { LocalRepository, type Group, type GroupImportPreview } from "../../../packages/local-data/src/index.js";
import { IndexedDbStore } from "../../../packages/vault/src/index.js";
import { replaceEntry, removeEntry } from "../../../packages/ledger/src/index.js";
import { csvExport, jsonExport } from "./export.js";
import { startPwa, checkPwaUpdate } from "./pwa.js";
import type { Tab, ScreenContent } from "./shell.js";
import type {GroupActions} from "./group-views.js";
import type {SettingsActions} from "./settings-view.js";
import {authCopy,passphraseMin,passphraseMax,type AuthActions} from "./auth-contract.js";
import {expenseFromForm,settlementFromForm} from "./group-forms.js";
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
let importPreview:GroupImportPreview|null=null;
let message="";
let lockPoll:ReturnType<typeof setInterval>|undefined;
function el<K extends keyof HTMLElementTagNameMap>(tag:K, text="",cls=""):HTMLElementTagNameMap[K]{
  const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;
}
function brand(){const b=el("div","","brand");const img=el("img");img.src="./brand.svg";img.alt="";b.append(img,el("span","splitlume"));return b}
function field(label:string,type:string,autocomplete:string){const l=el("label",label);const i=el("input");i.type=type;i.required=true;i.setAttribute("autocomplete",autocomplete);i.maxLength=type==="password"?passphraseMax:120;l.append(i);return {l,i}}
function errorBox(){const n=el("p",message,"error");n.setAttribute("role","alert");n.tabIndex=-1;return n}
function focusMain(){document.querySelector<HTMLElement>("#main")?.focus()}
function navigate(){render();focusMain()}
async function run(action:()=>Promise<void>,failure="Operation failed. Please try again."){
 if(busy)return;busy=true;message="";root.setAttribute("aria-busy","true");root.querySelectorAll("button,input,select").forEach(n=>{(n as HTMLButtonElement|HTMLInputElement|HTMLSelectElement).disabled=true});
 try{await action()}catch{message=failure}
 finally{busy=false;root.removeAttribute("aria-busy");try{exists=(await store.read())!==null}catch{/* keep last known state */}render();if(message)root.querySelector<HTMLElement>("[role=alert]")?.focus();else focusMain()}
}
function auth(){
 if(shell){shell.mountAuth({exists,message,actions:authActions});return}
 // The first locked screen is deliberately native: React is fetched only on authentication.
 const main=el("main","","auth");main.id="main";main.tabIndex=-1;main.dataset.renderer="native";
 const panel=el("section","","panel");panel.append(brand(),el("h1",authCopy.title(exists)),el("p",authCopy.subtitle(exists),"muted"));
 const form=el("form","","form");const name=field("Your name","text","name");const pass=field("Passphrase","password",exists?"current-password":"new-password");pass.i.minLength=passphraseMin;
 if(!exists)form.append(name.l);form.append(pass.l);
 const submit=el("button",authCopy.submit(exists),"primary");submit.type="submit";form.append(submit);
 form.addEventListener("submit",e=>{e.preventDefault();const secret=pass.i.value;const display=name.i.value.trim();pass.i.value="";
  authActions.authenticate(display,secret);});
 panel.append(form,errorBox(),el("p",authCopy.privacy,"hint muted"));panel.append(restoreForm());main.append(panel);mountLegacy(main);
}
function updateGroup(groupId:string,edit:(g:Group)=>void){return repo.changeGroup(groupId,edit)}
const saveFailure="Could not save. Check amounts, participants and exact totals, then try again.";
function clearImport(){importPreview=null;repo.cancelGroupImport()}
const groupActions:GroupActions={
 exportGroup:(id,pass,confirmation)=>void run(async()=>{
  if(pass!==confirmation)throw Error("Passphrases differ");
  download("splitlume-group.json",await repo.exportGroup(id,pass),"application/json");
 },"Could not export group. Check the matching passphrases and group size."),
 previewImport:(file,pass)=>void run(async()=>{
  clearImport();
  if(!file||file.size>12*1024*1024)throw Error("Invalid file");
  importPreview=await repo.previewGroupImport(await file.text(),pass);
 },"Could not preview group. Check the file, passphrase, group limits and whether it already exists."),
 importGroup:(token,member,consent)=>void run(async()=>{
  try{
   if(!consent)throw Error("Confirmation required");
   selectedGroup=await repo.importGroup(token,member);editing=null;
  }finally{clearImport()}
 },"Could not import group. Open the file again and select an eligible participant."),
 cancelImport:()=>{clearImport();message="";navigate()},
 open:id=>{selectedGroup=id;editing=null;message="";navigate()},
 back:()=>{selectedGroup=null;editing=null;navigate()},
 create:name=>void run(()=>repo.change(d=>{d.groups.push({id:crypto.randomUUID(),name,currency:"INR",people:[{...d.profile}],entries:[]})}),"Could not create group. Check its name or unlock again."),
 createFriend:name=>void run(()=>repo.createFriend(name),"Could not add friend. Use a distinct name or open an existing friend."),
 repaymentMode:(id,direct)=>void run(async()=>{await repo.setDirectRepayments(id,direct);editing=null},"Could not change repayment mode. Restore archived groups first."),
 archive:(id,archived)=>void run(async()=>{await repo.setGroupArchived(id,archived);editing=null},"Could not change group archive status. Unlock and try again."),
 rename:(id,name)=>void run(()=>repo.renameGroup(id,name),"Could not rename ledger. Check its name or unlock again."),
 deleteGroup:id=>{if(confirm("Delete this settled ledger and its entries? You can undo the deletion in Settings while it remains in the last 20 changes."))void run(async()=>{await repo.deleteGroup(id);selectedGroup=null;editing=null},"Could not delete group. Settle all participant balances first.")},
 add:(id,name)=>void run(()=>updateGroup(id,g=>{if(g.friend)throw Error("Friend ledgers have exactly two participants");g.people.push({id:crypto.randomUUID(),name})}),saveFailure),
 remove:(id,person)=>{if(confirm("Remove this participant?"))void run(()=>repo.removeUnusedMember(id,person))},
 departure:(id,person,departed)=>{
  if(confirm(departed?"Mark this settled member as departed? Their historical entries are preserved and read-only until reactivation.":"Reactivate this member for new expenses and settlements?"))void run(async()=>{await repo.setMemberDeparted(id,person,departed);editing=null},"Could not change membership. Clear all member obligations and restore archived groups first.");
 },
 edit:id=>{editing=id;if(id){render();document.querySelector<HTMLInputElement>("#expense-description")?.focus()}else navigate()},
 save:(group,entry,data)=>void run(async()=>{await updateGroup(group,g=>{const expense=expenseFromForm(g,data,entry??crypto.randomUUID());g.entries=entry?replaceEntry(g.entries,expense):[...g.entries,expense]});editing=null},saveFailure),
 settle:(group,data)=>void run(()=>updateGroup(group,g=>{g.entries.push(settlementFromForm(g,data,crypto.randomUUID()))}),saveFailure),
 deleteEntry:(group,entry)=>{if(confirm("Delete this entry? You can undo the change in Settings."))void run(async()=>{await updateGroup(group,g=>{g.entries=removeEntry(g.entries,entry)});editing=null})}
};

function download(name:string,raw:string,type:string){
 const url=URL.createObjectURL(new Blob([raw],{type}));const a=el("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function restoreForm(){
 const form=el("form","","form");form.append(el("h2",authCopy.restoreTitle),el("p",authCopy.restoreNotice,"muted"));
 const file=field("Encrypted backup file","file","off");file.i.accept=authCopy.backupAccept;
 const secret=field("Backup passphrase","password","current-password");secret.i.minLength=passphraseMin;
 form.append(file.l,secret.l);
 const consent=el("input");consent.type="checkbox";const label=el("label",authCopy.restoreConsent,"check");label.prepend(consent);if(exists){consent.required=true;form.append(label)}
 const b=el("button",authCopy.restoreSubmit,"primary");b.type="submit";form.append(b);
 form.addEventListener("submit",e=>{
  e.preventDefault();const selected=file.i.files?.[0];const pass=secret.i.value;secret.i.value="";
  const overwrite=exists&&consent.checked;
  settingsActions.restore(selected,pass,overwrite);
 });return form;
}
const settingsActions:SettingsActions={
 backup:()=>void run(async()=>download("splitlume-backup.json",await repo.backup(),"application/json")),
 undo:()=>void run(()=>repo.undo(),"Nothing to undo, or vault is locked."),
 rename:name=>void run(()=>repo.renameProfile(name),"Could not save. Check amounts, participants and exact totals, then try again."),
 exportData:format=>{if(confirm("Export unencrypted private financial data?"))void run(async()=>download("splitlume-export."+format.toLowerCase(),format==="JSON"?jsonExport(repo.current()):csvExport(repo.current()),format==="JSON"?"application/json":"text/csv"))},
 restore:(selected,pass,overwrite)=>void run(async()=>{
  if(!selected||selected.size>12*1024*1024)throw Error("Invalid backup file");
  await repo.restore(await selected.text(),pass,overwrite);exists=true;page="Overview";message="Backup restored. Unlock with its passphrase.";
 },"Restore failed. Check the backup, passphrase and overwrite confirmation. Existing data was not replaced by an invalid backup."),
 update:()=>void run(()=>checkPwaUpdate(),"Could not check for updates. Reconnect and try again."),
 persist:()=>void run(async()=>{
  if(!navigator.storage?.persist)throw Error("Unsupported");
  message=await navigator.storage.persist()?"Persistent storage granted.":"Persistent storage was not granted. Keep backups.";
 },"Persistent storage is unavailable in this browser."),
 erase:(pass,confirmation)=>void run(async()=>{
  if(confirmation!=="DELETE")throw Error("Confirmation required");await repo.erase(pass);exists=false;page="Overview";message="Local vault deleted.";
 },"Deletion failed. Check your passphrase and type DELETE exactly.")
};
const authActions:AuthActions={
 authenticate:(name,pass)=>void run(async()=>{
  await ensureShell();
  if(exists)await repo.unlock(pass);else{await repo.create(pass,name);exists=true}
  page="Overview";
 },exists?"Cannot unlock. Check your passphrase and try again.":"Could not create profile. Use a valid name and passphrase."),
 restore:settingsActions.restore
};
function render(){
 if(!repo.unlocked){clearImport();clearInterval(lockPoll);lockPoll=undefined;selectedGroup=null;editing=null;auth();return}
 // Only authenticated screens need idle-lock polling. Cold and locked screens do no periodic DOM work.
 lockPoll??=setInterval(()=>{if(!repo.unlocked&&!busy){message="Vault locked after inactivity.";navigate()}},250);
 const s=repo.current();
 let content:ScreenContent;
 if(page==="Overview")content={kind:"overview",snapshot:s};
 else if(page==="Activity")content={kind:"activity",snapshot:s};
 else if(page==="Groups")content={kind:"groups",snapshot:s,selected:selectedGroup,editing,preview:importPreview,actions:groupActions};
 else content={kind:"settings",snapshot:s,exists,actions:settingsActions};
 shell!.mountShell({page,message,content,onNavigate:tab=>{clearImport();page=tab;selectedGroup=null;editing=null;message="";navigate()},onLock:()=>{repo.lock();selectedGroup=null;editing=null;message="";navigate()}});

}
async function start(){
 try{
 store=await IndexedDbStore.connect();repo=new LocalRepository(store);exists=(await store.read())!==null;render();
 for(const event of ["pointerdown","keydown"])document.addEventListener(event,()=>repo.touch(),{passive:true});
 window.addEventListener("pagehide",()=>{clearImport();repo.lock()});
 window.addEventListener("pageshow",e=>{if(e.persisted){repo.lock();render()}});
 }catch{const main=el("main");main.id="main";main.tabIndex=-1;main.append(el("h1","Storage unavailable"),el("p","Use a supported browser on HTTPS or localhost with local storage enabled."));mountLegacy(main)}
}
// Render the local profile before competing with its first paint for cache installation.
void start().then(()=>{
 const prepare=()=>{if("requestIdleCallback" in window)window.requestIdleCallback(()=>void startPwa(),{timeout:1000});else void startPwa()};
 if(document.readyState==="complete")prepare();else window.addEventListener("load",prepare,{once:true});
});
