import type {ReactNode} from "react";
import type {Snapshot} from "../../../packages/local-data/src/index.js";
import {activityRows,balanceTotals,formatAmount} from "./presentation.js";

export function Panel({title,children}:{title:string;children:ReactNode}){
 return <section className="panel"><h2>{title}</h2>{children}</section>;
}
function BalanceCard({currency,owed,owes}:{currency:string;owed:bigint;owes:bigint}){
 return <Panel title={currency+" balance"}>
  <p className="metric">{formatAmount(owed-owes,currency)}</p>
  <p>{"You are owed: "+formatAmount(owed,currency)}</p>
  <p>{"You owe: "+formatAmount(owes,currency)}</p>
 </Panel>;
}
export function Overview({snapshot}:{snapshot:Snapshot}){
 const totals=balanceTotals(snapshot);
 return <>
  <p className="muted">{"Welcome, "+snapshot.profile.name}</p>
  <div className="cards" data-view="overview">
   {totals.size===0?<Panel title="Your balances"><p className="muted">No balances yet. Create a group to begin.</p></Panel>:
    [...totals].map(([currency,balance])=><BalanceCard key={currency} currency={currency} {...balance}/>)}
  </div>
 </>;
}
export function Activity({snapshot}:{snapshot:Snapshot}){
 const rows=activityRows(snapshot);
 return <Panel title="Ledger entries">
  {rows.length===0?<p className="muted" data-view="activity">No recorded entries yet.</p>:
   <ul role="list" className="activity-list" data-view="activity">{rows.map(row=><li key={row.key}>{row.group+" · "+row.description+" · "+row.amount}</li>)}</ul>}
 </Panel>;
}
