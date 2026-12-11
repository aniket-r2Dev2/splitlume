import {useState} from "react";
import {Field,Money,Submit,capture} from "./fields.js";
import {isGroupSettled,type Group,type Snapshot} from "../../../packages/local-data/src/index.js";
import {balances,simplify,directRepayments,type Expense,type Transfer} from "../../../packages/ledger/src/index.js";
import {formatAmount as format} from "./presentation.js";
import {decimal,today,text,removable} from "./group-forms.js";
import {Panel} from "./views.js";

export type GroupActions={
 open:(id:string)=>void;back:()=>void;create:(name:string)=>void;add:(id:string,name:string)=>void;
 repaymentMode:(id:string,direct:boolean)=>void;
 archive:(id:string,archived:boolean)=>void;rename:(id:string,name:string)=>void;deleteGroup:(id:string)=>void;
 remove:(id:string,person:string)=>void;edit:(id:string|null)=>void;
 save:(group:string,entry:string|null,data:FormData)=>void;
 settle:(group:string,data:FormData)=>void;deleteEntry:(group:string,entry:string)=>void;
};
export type GroupScreen={snapshot:Snapshot;selected:string|null;editing:string|null;actions:GroupActions};
function GroupList({snapshot,actions}:GroupScreen){
 const active=snapshot.groups.filter(g=>!g.archived),archived=snapshot.groups.filter(g=>g.archived);
 return <><Panel title="Your groups">
  {active.map(g=><div className="group" key={g.id}><strong>{g.name}</strong><span className="muted">{g.people.length+" members · "+g.entries.length+" entries"}</span><button type="button" aria-label={"Open group: "+g.name} onClick={()=>actions.open(g.id)}>Open group</button></div>)}
  {!active.length&&<p className="muted">{archived.length?"No active groups.":"No groups yet."}</p>}
  <form className="form" onSubmit={e=>actions.create(text(capture(e),"name").trim())}><Field label="Group name" name="name"/><Submit>Create group</Submit></form>
 </Panel>
 {archived.length>0&&<Panel title="Archived groups"><p className="muted">Archived groups still count toward your balances and activity.</p>
  {archived.map(g=><div className="group" key={g.id}><strong>{g.name}</strong><span className="muted">{g.people.length+" members · "+g.entries.length+" entries"}</span><button type="button" aria-label={"Open archived group: "+g.name} onClick={()=>actions.open(g.id)}>Open archived group</button></div>)}
 </Panel>}</>;
}
function ExpenseForm({group:g,edit,actions}:{group:Group;edit:Expense|undefined;actions:GroupActions}){
 const [mode,setMode]=useState(edit?"exact":"equal");
 const [included,setIncluded]=useState(()=>g.people.map(p=>edit?edit.shares.some(a=>a.personId===p.id):true));
 return <form className="panel" onSubmit={e=>actions.save(g.id,edit?.id??null,capture(e))}>
  <h2>{edit?"Edit expense":"Add expense"}</h2>
  <Field label="Description" id="expense-description" name="description" defaultValue={edit?.description??""}/>
  <Field label="Expense date" name="date" type="date" defaultValue={edit?.date??today()}/>
  <Money label="Total amount (₹)" name="total" defaultValue={edit?decimal(edit.amount):""}/>
  <fieldset><legend>Amounts paid</legend><p className="muted">Payments must equal the total amount.</p>
   {g.people.map((p,i)=><Money key={p.id} label={"Paid by "+p.name} name={"payer-"+i} required={false} defaultValue={edit?decimal(edit.payers.find(a=>a.personId===p.id)?.amount??0):""}/>)}
  </fieldset>
  <label><span id="split-method-label">Split method</span><select aria-labelledby="split-method-label" name="mode" value={mode} onChange={e=>setMode(e.currentTarget.value)}><option value="equal">Equal split</option><option value="exact">Custom amounts</option><option value="percentage">Percentages</option><option value="weighted">Weighted shares</option><option value="adjustment">Adjustments</option></select></label>
  <fieldset><legend>Participants and shares</legend>
   {mode==="percentage"&&<p className="muted">Enter positive percentages totaling 100%, with up to two decimal places.</p>}
   {mode==="weighted"&&<p className="muted">Enter positive whole-number shares, for example 3 and 2. Rounding uses the largest remainder.</p>}
   {mode==="adjustment"&&<p className="muted">Enter extra amounts for selected participants. The remaining total is divided equally. Extras must not exceed the total.</p>}
   {edit&&<p className="muted">Existing expenses open as exact amounts to preserve their recorded allocation.</p>}
   {g.people.map((p,i)=>{const show=mode==="exact"&&included[i];return <div className="share-fields" key={p.id}>
    <label className="check"><input type="checkbox" name={"include-"+i} checked={included[i]??false} onChange={e=>{const checked=e.currentTarget.checked;setIncluded(prev=>prev.map((v,index)=>index===i?checked:v))}}/>{"Include "+p.name}</label>
    <div hidden={!show}><Money label={"Share for "+p.name} name={"share-"+i} disabled={!show} required={!!show} defaultValue={edit?decimal(edit.shares.find(a=>a.personId===p.id)?.amount??0):""}/></div>
    {mode==="percentage"&&included[i]&&<Field label={"Percentage for "+p.name} name={"percent-"+i} inputMode="decimal"/>}
    {mode==="adjustment"&&included[i]&&<Money label={"Extra for "+p.name} name={"extra-"+i} required={false} defaultValue=""/>}
    {mode==="weighted"&&included[i]&&<Field label={"Weight for "+p.name} name={"weight-"+i} inputMode="numeric" defaultValue="1"/>}
   </div>})}
  </fieldset>
  <Submit>{edit?"Save expense":"Add expense"}</Submit>
  {edit&&<button type="button" onClick={()=>actions.edit(null)}>Cancel edit</button>}
 </form>;
}
function SettlementForm({group:g,suggestion,actions}:{group:Group;suggestion:Transfer|undefined;actions:GroupActions}){
 return <form className="form" onSubmit={e=>actions.settle(g.id,capture(e))}>
  <label><span id="settlement-from-label">Paid by</span><select aria-labelledby="settlement-from-label" name="from" defaultValue={suggestion?.from??g.people[0]!.id}>{g.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  <label><span id="settlement-to-label">Paid to</span><select aria-labelledby="settlement-to-label" name="to" defaultValue={suggestion?.to??g.people[1]!.id}>{g.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  <Money label="Settlement amount (₹)" name="amount" defaultValue={suggestion?decimal(suggestion.amount):""}/>
  <Submit>Record settlement</Submit>
 </form>;
}
function GroupManagement({group,actions}:{group:Group;actions:GroupActions}){
 const settled=isGroupSettled(group);
 if(group.archived)return <Panel title="Group settings"><p className="muted">This group is archived. Restore it to make changes or record repayments. Its history and balances are preserved.</p><button type="button" onClick={()=>actions.archive(group.id,false)}>Restore group</button></Panel>;
 return <Panel title="Group settings">
  <form className="form" onSubmit={e=>actions.rename(group.id,text(capture(e),"name").trim())}>
   <Field label="New group name" name="name" defaultValue={group.name}/><Submit>Rename group</Submit>
  </form>
  <p className="muted">Repayment mode changes suggestions only, not expenses, payments or net balances. Direct mode nets each pair separately and can retain circular debts even when net balances are zero.</p>
  <button type="button" onClick={()=>actions.repaymentMode(group.id,!group.directRepayments)}>{group.directRepayments?"Use simplified repayments":"Use direct repayments"}</button>
  <p className="muted">Archiving keeps all history and balances but makes this group read-only until restored.</p>
  <button type="button" onClick={()=>actions.archive(group.id,true)}>Archive group</button>
  <p className="muted">{settled?"Deleting a group removes its expenses and settlements from your active history. You can undo the deletion in Settings while it remains in the last 20 changes.":"Settle all participant balances before deleting this group."}</p>
  {!settled&&group.directRepayments&&<p className="muted">All direct obligations must also be cleared in direct mode.</p>}
  <button type="button" disabled={!settled} onClick={()=>actions.deleteGroup(group.id)}>Delete group</button>
 </Panel>;
}
function GroupDetail({group:g,snapshot,editing,actions}:{group:Group}&GroupScreen){
 const current=balances(g.people.map(p=>p.id),g.entries);
 const suggestions=g.directRepayments?directRepayments(g.people.map(p=>p.id),g.entries):simplify(current);
 const byName=(id:string)=>g.people.find(p=>p.id===id)?.name??"Unknown participant";
 const edit=g.entries.find((e):e is Expense=>e.id===editing&&e.kind==="expense");
 return <>
  <button type="button" onClick={actions.back}>Back to groups</button><h2>{g.name}</h2>
  {g.archived&&<p className="notice">Archived group. Restore to edit or settle balances.</p>}
  <Panel title="Participants">
   {g.people.map(p=><div className="group" key={p.id}><span>{p.name+(p.id===snapshot.profile.id?" (you)":"")}</span><strong>{format(BigInt(current.get(p.id)??0),g.currency)}</strong>
    {!g.archived&&removable(g,snapshot.profile.id,p.id)&&<button type="button" onClick={()=>actions.remove(g.id,p.id)}>{"Remove "+p.name}</button>}</div>)}
   {!g.archived&&<form className="form" onSubmit={e=>actions.add(g.id,text(capture(e),"name").trim())}><Field name="name" label="Participant name"/><Submit>Add participant</Submit></form>}
  </Panel>
  {g.currency!=="INR"?<p className="notice">Expense entry is currently available for INR groups only.</p>:<>
   {!g.archived&&<ExpenseForm group={g} edit={edit} actions={actions}/>}
   <Panel title="Suggested repayments">
    <p className="muted">{g.directRepayments?"Direct repayments: bilateral debts, including circular obligations.":"Simplified repayments: net balances matched across participants."}</p>
    {g.directRepayments&&suggestions.length>0&&[...current.values()].every(n=>n===0)&&<p className="notice">Net balances are zero, but direct obligations remain.</p>}
    {!suggestions.length&&<p className="muted">Everyone is settled up.</p>}
    {suggestions.map((t,i)=><p key={JSON.stringify([t.from,t.to,i])}>{byName(t.from)+" pays "+byName(t.to)+": "+format(BigInt(t.amount),g.currency)}</p>)}
    {!g.archived&&g.people.length>=2&&<SettlementForm group={g} suggestion={suggestions[0]} actions={actions}/>}
   </Panel>
   <Panel title="Group entries">
    {!g.entries.length&&<p className="muted">No entries yet.</p>}
    {g.entries.map(e=><div className="entry" key={e.id}>
     <strong>{e.kind==="expense"?e.description??"Expense":"Settlement"}</strong><p>{format(BigInt(e.amount),g.currency)}</p>
     {e.kind==="expense"?<>{e.date&&<small>{e.date}</small>}<small>{"Paid: "+e.payers.map(a=>byName(a.personId)+" "+format(BigInt(a.amount),g.currency)).join(", ")}</small><small>{"Shares: "+e.shares.map(a=>byName(a.personId)+" "+format(BigInt(a.amount),g.currency)).join(", ")}</small>
      {!g.archived&&<button type="button" aria-label={"Edit expense: "+(e.description??"Expense")} onClick={()=>actions.edit(e.id)}>Edit expense</button>}</>:<small>{byName(e.from)+" paid "+byName(e.to)}</small>}
     {!g.archived&&<button type="button" aria-label={"Delete entry: "+(e.kind==="expense"?e.description??"Expense":"Settlement")} onClick={()=>actions.deleteEntry(g.id,e.id)}>Delete entry</button>}
    </div>)}
   </Panel>
  </>}
  <GroupManagement group={g} actions={actions}/>
 </>;
}
export function Groups(props:GroupScreen){
 const group=props.snapshot.groups.find(g=>g.id===props.selected);
 return <div className="group-screen" data-view="groups">{group?<GroupDetail {...props} group={group}/>:<GroupList {...props}/>}</div>;
}
