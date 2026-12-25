import {memberForProfile,type Snapshot} from "../../../packages/local-data/src/index.js";
import {balances} from "../../../packages/ledger/src/index.js";
export function formatAmount(n:bigint,currency:string){
 // Exact minor units; group currency exponent registry is not implemented yet.
 if(currency==="INR"){const magnitude=n<0n?-n:n;return (n<0n?"−":"")+"₹"+(magnitude/100n).toLocaleString("en-IN")+"."+String(magnitude%100n).padStart(2,"0")}
 return currency+" "+n.toLocaleString()+" minor units";
}

export function balanceTotals(s:Snapshot){
 const result=new Map<string,{owed:bigint;owes:bigint}>();
 for(const group of s.groups){const b=balances(group.people.map(p=>p.id),group.entries).get(memberForProfile(group,s.profile.id))??0;const t=result.get(group.currency)??{owed:0n,owes:0n};if(b>0)t.owed+=BigInt(b);else t.owes-=BigInt(b);result.set(group.currency,t)}
 return result;
}

export function activityRows(s:Snapshot){
 return s.groups.flatMap(group=>group.entries.map(entry=>({
  key:JSON.stringify([group.id,entry.id]),
  group:group.friend?"Friend: "+group.name:group.name,
  description:entry.kind==="expense"?entry.description??"Expense":"Settlement",
  amount:formatAmount(BigInt(entry.amount),group.currency)
 })));
}
