import {useState} from "react";
import {Field,Money,Submit,capture} from "./fields.js";
import {activePeople,departureBlockers,entryHasDeparted,isGroupSettled,memberForProfile,type Group,type GroupImportPreview,type Snapshot} from "../../../packages/local-data/src/index.js";
import {balances,simplify,directRepayments,type Expense,type Transfer} from "../../../packages/ledger/src/index.js";
import {formatAmount as format} from "./presentation.js";
import {decimal,today,text,removable} from "./group-forms.js";
import {Panel} from "./views.js";
import {GroupExport,GroupImport,GroupPreview,type TransferActions} from "./group-transfer-view.js";

export type GroupActions=TransferActions&{
 open:(id:string)=>void;back:()=>void;create:(name:string)=>void;createFriend:(name:string)=>void;add:(id:string,name:string)=>void;
 repaymentMode:(id:string,direct:boolean)=>void;
 archive:(id:string,archived:boolean)=>void;rename:(id:string,name:string)=>void;deleteGroup:(id:string)=>void;
 remove:(id:string,person:string)=>void;departure:(id:string,person:string,departed:boolean)=>void;edit:(id:string|null)=>void;
 save:(group:string,entry:string|null,data:FormData)=>void;
 settle:(group:string,data:FormData)=>void;deleteEntry:(group:string,entry:string)=>void;
};
export type GroupScreen={snapshot:Snapshot;selected:string|null;editing:string|null;preview?:GroupImportPreview|null;actions:GroupActions};
function groupSummary(g:Group){
 const count=activePeople(g).length;
 return count+" active "+(count===1?"member":"members")+" · "+g.entries.length+" "+(g.entries.length===1?"entry":"entries");
}
function GroupList({snapshot,actions}:GroupScreen){
 const active=snapshot.groups.filter(g=>!g.archived&&!g.friend),archived=snapshot.groups.filter(g=>g.archived&&!g.friend);
 const friends=snapshot.groups.filter(g=>!g.archived&&g.friend),archivedFriends=snapshot.groups.filter(g=>g.archived&&g.friend);
 const friendRow=(g:Group)=>{const amount=balances(g.people.map(p=>p.id),g.entries).get(snapshot.profile.id)??0;return <div className="group" key={g.id}><strong>{g.name}</strong><span className="muted">{amount===0?"Settled up":amount>0?"You are owed "+format(BigInt(amount),g.currency):"You owe "+format(-BigInt(amount),g.currency)}</span><button type="button" aria-label={(g.archived?"Open archived friend: ":"Open friend: ")+g.name} onClick={()=>actions.open(g.id)}>{g.archived?"Open archived friend":"Open friend"}</button></div>};
 return <><Panel title="Your groups">
  {active.map(g=><div className="group" key={g.id}><strong>{g.name}</strong><span className="muted">{groupSummary(g)}</span><button type="button" aria-label={"Open group: "+g.name} onClick={()=>actions.open(g.id)}>Open group</button></div>)}
  {!active.length&&<p className="muted">{archived.length?"No active groups.":"No groups yet."}</p>}
  <form className="form" onSubmit={e=>actions.create(text(capture(e),"name").trim())}><Field label="Group name" name="name"/><Submit>Create group</Submit></form>
 </Panel>
 {archived.length>0&&<Panel title="Archived groups"><p className="muted">Archived groups still count toward your balances and activity.</p>
  {archived.map(g=><div className="group" key={g.id}><strong>{g.name}</strong><span className="muted">{groupSummary(g)}</span><button type="button" aria-label={"Open archived group: "+g.name} onClick={()=>actions.open(g.id)}>Open archived group</button></div>)}
 </Panel>}
 <Panel title="Friends">
  <p className="muted">Keep one-to-one expenses separate from groups. Friends are local records, not shared accounts. Use distinct names for each friend, including archived friends.</p>
  {friends.map(friendRow)}
  {!friends.length&&<p className="muted">No active friends yet.</p>}
  <form className="form" onSubmit={e=>actions.createFriend(text(capture(e),"name").trim())}><Field label="Friend name" name="name"/><Submit>Add friend</Submit></form>
 </Panel>
 {archivedFriends.length>0&&<Panel title="Archived friends">{archivedFriends.map(friendRow)}</Panel>}
 <GroupImport actions={actions}/></>;
}
function personName(g:Group,id:string){
 const p=g.people.find(p=>p.id===id);
 if(!p)return "Unknown participant";
 return g.friend&&g.people[0]?.name===g.people[1]?.name?p.name+(id===g.people[0]?.id?" (you)":" (friend)"):p.name;
}
function ExpenseForm({group:g,edit,actions}:{group:Group;edit:Expense|undefined;actions:GroupActions}){
 const people=activePeople(g);
 const [mode,setMode]=useState(edit?"exact":"equal");
 const [included,setIncluded]=useState(()=>people.map(p=>edit?edit.shares.some(a=>a.personId===p.id):true));
 return <form className="panel" onSubmit={e=>actions.save(g.id,edit?.id??null,capture(e))}>
  <h2>{edit?"Edit expense":"Add expense"}</h2>
  <Field label="Description" id="expense-description" name="description" defaultValue={edit?.description??""}/>
  <Field label="Expense date" name="date" type="date" defaultValue={edit?.date??today()}/>
  <Money label="Total amount (₹)" name="total" defaultValue={edit?decimal(edit.amount):""}/>
  <fieldset><legend>Amounts paid</legend><p className="muted">Payments must equal the total amount.</p>
   {people.map((p,i)=><Money key={p.id} label={"Paid by "+personName(g,p.id)} name={"payer-"+i} required={false} defaultValue={edit?decimal(edit.payers.find(a=>a.personId===p.id)?.amount??0):""}/>)}
  </fieldset>
  <label><span id="split-method-label">Split method</span><select aria-labelledby="split-method-label" name="mode" value={mode} onChange={e=>setMode(e.currentTarget.value)}><option value="equal">Equal split</option><option value="exact">Custom amounts</option><option value="percentage">Percentages</option><option value="weighted">Weighted shares</option><option value="adjustment">Adjustments</option></select></label>
  <fieldset><legend>Participants and shares</legend>
   {mode==="percentage"&&<p className="muted">Enter positive percentages totaling 100%, with up to two decimal places.</p>}
   {mode==="weighted"&&<p className="muted">Enter positive whole-number shares, for example 3 and 2. Rounding uses the largest remainder.</p>}
   {mode==="adjustment"&&<p className="muted">Enter extra amounts for selected participants. The remaining total is divided equally. Extras must not exceed the total.</p>}
   {edit&&<p className="muted">Existing expenses open as exact amounts to preserve their recorded allocation.</p>}
   {people.map((p,i)=>{const show=mode==="exact"&&included[i];return <div className="share-fields" key={p.id}>
    <label className="check"><input type="checkbox" name={"include-"+i} checked={included[i]??false} onChange={e=>{const checked=e.currentTarget.checked;setIncluded(prev=>prev.map((v,index)=>index===i?checked:v))}}/>{"Include "+personName(g,p.id)}</label>
    <div hidden={!show}><Money label={"Share for "+personName(g,p.id)} name={"share-"+i} disabled={!show} required={!!show} defaultValue={edit?decimal(edit.shares.find(a=>a.personId===p.id)?.amount??0):""}/></div>
    {mode==="percentage"&&included[i]&&<Field label={"Percentage for "+personName(g,p.id)} name={"percent-"+i} inputMode="decimal"/>}
    {mode==="adjustment"&&included[i]&&<Money label={"Extra for "+personName(g,p.id)} name={"extra-"+i} required={false} defaultValue=""/>}
    {mode==="weighted"&&included[i]&&<Field label={"Weight for "+personName(g,p.id)} name={"weight-"+i} inputMode="numeric" defaultValue="1"/>}
   </div>})}
  </fieldset>
  <Submit>{edit?"Save expense":"Add expense"}</Submit>
  {edit&&<button type="button" onClick={()=>actions.edit(null)}>Cancel edit</button>}
 </form>;
}
function SettlementForm({group:g,suggestion,actions}:{group:Group;suggestion:Transfer|undefined;actions:GroupActions}){
 const people=activePeople(g);
 return <form className="form" onSubmit={e=>actions.settle(g.id,capture(e))}>
  <label><span id="settlement-from-label">Paid by</span><select aria-labelledby="settlement-from-label" name="from" defaultValue={suggestion?.from??people[0]!.id}>{people.map(p=><option key={p.id} value={p.id}>{personName(g,p.id)}</option>)}</select></label>
  <label><span id="settlement-to-label">Paid to</span><select aria-labelledby="settlement-to-label" name="to" defaultValue={suggestion?.to??people[1]!.id}>{people.map(p=><option key={p.id} value={p.id}>{personName(g,p.id)}</option>)}</select></label>
  <Money label="Settlement amount (₹)" name="amount" defaultValue={suggestion?decimal(suggestion.amount):""}/>
  <Submit>Record settlement</Submit>
 </form>;
}
function GroupManagement({group,actions}:{group:Group;actions:GroupActions}){
 const settled=isGroupSettled(group);
 const kind=group.friend?"friend":"group";
 if(group.archived)return <Panel title={group.friend?"Friend settings":"Group settings"}><p className="muted">{"This "+kind+" is archived. Restore it to make changes or record repayments. Its history and balances are preserved."}</p><button type="button" onClick={()=>actions.archive(group.id,false)}>{"Restore "+kind}</button></Panel>;
 return <Panel title={group.friend?"Friend settings":"Group settings"}>
  <form className="form" onSubmit={e=>actions.rename(group.id,text(capture(e),"name").trim())}>
   <Field label={"New "+kind+" name"} name="name" defaultValue={group.name}/><Submit>{"Rename "+kind}</Submit>
  </form>
  {!group.friend&&<><p className="muted">Repayment mode changes suggestions only, not expenses, payments or net balances. Direct mode nets each pair separately and can retain circular debts even when net balances are zero.</p>
  <button type="button" onClick={()=>actions.repaymentMode(group.id,!group.directRepayments)}>{group.directRepayments?"Use simplified repayments":"Use direct repayments"}</button></>}
  <p className="muted">{"Archiving keeps all history and balances but makes this "+kind+" read-only until restored."}</p>
  <button type="button" onClick={()=>actions.archive(group.id,true)}>{"Archive "+kind}</button>
  <p className="muted">{settled?"Deleting this "+kind+" removes its expenses and settlements from your active history. You can undo the deletion in Settings while it remains in the last 20 changes.":"Settle all participant balances before deleting this "+kind+"."}</p>
  {!settled&&group.directRepayments&&<p className="muted">All direct obligations must also be cleared in direct mode.</p>}
  <button type="button" disabled={!settled} onClick={()=>actions.deleteGroup(group.id)}>{"Delete "+kind}</button>
 </Panel>;
}
function GroupDetail({group:g,snapshot,editing,actions}:{group:Group}&GroupScreen){
 const current=balances(g.people.map(p=>p.id),g.entries);
 const suggestions=g.directRepayments?directRepayments(g.people.map(p=>p.id),g.entries):simplify(current);
 const byName=(id:string)=>personName(g,id);
 const edit=g.entries.find((e):e is Expense=>e.id===editing&&e.kind==="expense"&&!entryHasDeparted(g,e));
 const localId=memberForProfile(g,snapshot.profile.id);
 const people=activePeople(g),blocked=g.friend||g.archived?new Set<string>():departureBlockers(g);
 return <>
  <button type="button" onClick={actions.back}>Back to groups</button><h2>{g.name}</h2>
  {g.archived&&<p className="notice">{g.friend?"Archived friend. Restore to edit or settle balances.":"Archived group. Restore to edit or settle balances."}</p>}
  <Panel title={g.friend?"Friend balance":"Participants"}>
   {g.people.map(p=><div className="group" key={p.id}><span>{p.name+(p.id===localId?" (you)":p.departed?" (departed)":"")}</span><strong>{format(BigInt(current.get(p.id)??0),g.currency)}</strong>
    {!g.archived&&!g.friend&&removable(g,localId,p.id)&&<button type="button" onClick={()=>actions.remove(g.id,p.id)}>{"Remove "+p.name}</button>}
    {!g.archived&&!g.friend&&p.id!==localId&&(p.departed?
      <button type="button" onClick={()=>actions.departure(g.id,p.id,false)}>{"Reactivate "+p.name}</button>:
      !removable(g,localId,p.id)&&<><button type="button" disabled={people.length<2||blocked.has(p.id)} onClick={()=>actions.departure(g.id,p.id,true)}>{"Mark departed: "+p.name}</button>
      {blocked.has(p.id)&&<small className="muted">Clear all direct obligations before departure. {!g.directRepayments&&"Switch to direct repayments to see any remaining bilateral debts."}</small>}</>)}</div>)}
   {!g.archived&&!g.friend&&g.people.some(p=>p.departed)&&<p className="muted">Departed members retain their history and are excluded from new expenses and settlements. Reactivate a member to edit their historical entries.</p>}
   {!g.archived&&!g.friend&&<form className="form" onSubmit={e=>actions.add(g.id,text(capture(e),"name").trim())}><Field name="name" label="Participant name"/><Submit>Add participant</Submit></form>}
  </Panel>
  {g.currency!=="INR"?<p className="notice">Expense entry is currently available for INR groups only.</p>:<>
   {!g.archived&&<ExpenseForm group={g} edit={edit} actions={actions}/>}
   <Panel title="Suggested repayments">
    <p className="muted">{g.directRepayments?"Direct repayments: bilateral debts, including circular obligations.":"Simplified repayments: net balances matched across participants."}</p>
    {g.directRepayments&&suggestions.length>0&&[...current.values()].every(n=>n===0)&&<p className="notice">Net balances are zero, but direct obligations remain.</p>}
    {!suggestions.length&&<p className="muted">Everyone is settled up.</p>}
    {suggestions.map((t,i)=><p key={JSON.stringify([t.from,t.to,i])}>{byName(t.from)+" pays "+byName(t.to)+": "+format(BigInt(t.amount),g.currency)}</p>)}
    {!g.archived&&people.length>=2&&<SettlementForm group={g} suggestion={suggestions[0]} actions={actions}/>}
   </Panel>
   <Panel title={g.friend?"One-to-one entries":"Group entries"}>
    {!g.entries.length&&<p className="muted">No entries yet.</p>}
    {g.entries.map(e=><div className="entry" key={e.id}>
     <strong>{e.kind==="expense"?e.description??"Expense":"Settlement"}</strong><p>{format(BigInt(e.amount),g.currency)}</p>
     {e.kind==="expense"?<>{e.date&&<small>{e.date}</small>}<small>{"Paid: "+e.payers.map(a=>byName(a.personId)+" "+format(BigInt(a.amount),g.currency)).join(", ")}</small><small>{"Shares: "+e.shares.map(a=>byName(a.personId)+" "+format(BigInt(a.amount),g.currency)).join(", ")}</small>
      {!g.archived&&!entryHasDeparted(g,e)&&<button type="button" aria-label={"Edit expense: "+(e.description??"Expense")} onClick={()=>actions.edit(e.id)}>Edit expense</button>}</>:<small>{byName(e.from)+" paid "+byName(e.to)}</small>}
     {entryHasDeparted(g,e)&&<small className="muted">Read-only: departed member history.</small>}
     {!g.archived&&!entryHasDeparted(g,e)&&<button type="button" aria-label={"Delete entry: "+(e.kind==="expense"?e.description??"Expense":"Settlement")} onClick={()=>actions.deleteEntry(g.id,e.id)}>Delete entry</button>}
    </div>)}
   </Panel>
  </>}
  <GroupManagement group={g} actions={actions}/>
  {!g.friend&&<GroupExport group={g} actions={actions}/>}
 </>;
}
export function Groups(props:GroupScreen){
 const group=props.snapshot.groups.find(g=>g.id===props.selected);
 return <div className="group-screen" data-view="groups">{props.preview?<GroupPreview preview={props.preview} actions={props.actions}/>:group?<GroupDetail {...props} group={group}/>:<GroupList {...props}/>}</div>;
}
