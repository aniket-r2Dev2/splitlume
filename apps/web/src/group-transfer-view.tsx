import type {FormEvent} from "react";
import type {Group,GroupImportPreview} from "../../../packages/local-data/src/index.js";
import {balances} from "../../../packages/ledger/src/index.js";
import {Field,Submit,capture} from "./fields.js";
import {text} from "./group-forms.js";
import {Panel} from "./views.js";
import {formatAmount} from "./presentation.js";
import {passphraseMin,passphraseMax} from "./auth-contract.js";

export type TransferActions={
 exportGroup:(id:string,passphrase:string,confirmation:string)=>void;
 previewImport:(file:File|undefined,passphrase:string)=>void;
 importGroup:(token:string,memberId:string,consent:boolean)=>void;
 cancelImport:()=>void;
};
function secret(form:HTMLFormElement,data:FormData,name:string){
 const value=text(data,name),input=form.elements.namedItem(name);
 if(input instanceof HTMLInputElement)input.value="";
 return value;
}
export function GroupExport({group,actions}:{group:Group;actions:TransferActions}){
 function submit(e:FormEvent<HTMLFormElement>){
  const form=e.currentTarget,data=capture(e);
  actions.exportGroup(group.id,secret(form,data,"passphrase"),secret(form,data,"confirmation"));
 }
 return <Panel title="Share encrypted group snapshot">
  <p className="muted">This file contains this group's participants, expenses and settlements, not your other groups or vault backup. Share it only with trusted recipients, and send the separate passphrase securely. This is a snapshot, not live sync.</p>
  <form className="form" onSubmit={submit}>
   <Field label="Snapshot passphrase" name="passphrase" type="password" autoComplete="new-password" minLength={passphraseMin} maxLength={passphraseMax}/>
   <Field label="Confirm snapshot passphrase" name="confirmation" type="password" autoComplete="new-password" minLength={passphraseMin} maxLength={passphraseMax}/>
   <Submit>Download encrypted group snapshot</Submit>
  </form>
 </Panel>;
}
export function GroupImport({actions}:{actions:TransferActions}){
 function submit(e:FormEvent<HTMLFormElement>){
  const form=e.currentTarget,data=capture(e),file=data.get("file");
  actions.previewImport(file instanceof File&&file.name?file:undefined,secret(form,data,"passphrase"));
 }
 return <Panel title="Import group snapshot">
  <p className="muted">Open an encrypted snapshot from someone you trust. It cannot prove who sent it. Review the group and choose your participant before saving a separate local copy.</p>
  <form className="form" onSubmit={submit}>
   <Field label="Encrypted group snapshot file" name="file" type="file" accept=".json,application/json"/>
   <Field label="Snapshot import passphrase" name="passphrase" type="password" autoComplete="off" minLength={passphraseMin} maxLength={passphraseMax}/>
   <Submit>Preview group import</Submit>
  </form>
 </Panel>;
}
export function GroupPreview({preview,actions}:{preview:GroupImportPreview;actions:TransferActions}){
 const g=preview.group,values=balances(g.people.map(p=>p.id),g.entries),eligible=new Set(preview.eligibleIds);
 const counts=new Map<string,number>();for(const p of g.people)counts.set(p.name,(counts.get(p.name)??0)+1);
 const label=(p:Group["people"][number])=>(counts.get(p.name)??0)>1?p.name+" ("+p.id+")":p.name;
 const expenses=g.entries.filter(e=>e.kind==="expense"),settlements=g.entries.filter(e=>e.kind==="settlement");
 const total=(entries:Group["entries"])=>entries.reduce((n,e)=>n+BigInt(e.amount),0n);
 return <Panel title="Review group import">
  <h2>{g.name}</h2>
  <p>{g.currency+" · "+g.people.length+" participants · "+g.entries.length+" entries"}</p>
  <p>{expenses.length+" expenses · "+formatAmount(total(expenses),g.currency)}</p>
  <p>{settlements.length+" settlements · "+formatAmount(total(settlements),g.currency)}</p>
  <p className="muted">{(g.archived?"Archived group. ":"Active group. ")+(g.directRepayments?"Direct repayments.":"Simplified repayments.")}</p>
  <p className="muted">Participant net balances (positive = owed; negative = owes).</p>
  <ul className="activity-list" role="list">{g.people.map(p=><li key={p.id}>{label(p)+(p.departed?" (departed)":"")+": "+formatAmount(BigInt(values.get(p.id)??0),g.currency)}</li>)}</ul>
  <form className="form" onSubmit={e=>{const data=capture(e);actions.importGroup(preview.token,text(data,"member"),data.has("consent"))}}>
   <label><span id="import-member-label">Which participant are you?</span><select aria-labelledby="import-member-label" name="member" required defaultValue=""><option value="" disabled>Select your participant</option>{g.people.filter(p=>eligible.has(p.id)).map(p=><option key={p.id} value={p.id}>{label(p)}</option>)}</select></label>
   <label className="check"><input type="checkbox" name="consent" required/>I understand this is a separate local copy, not live sync.</label>
   <Submit>Import group</Submit>
   <button type="button" onClick={actions.cancelImport}>Cancel import</button>
  </form>
 </Panel>;
}
