import {equalSplit,type Expense,type Settlement} from "../../../packages/ledger/src/index.js";
import type {Group} from "../../../packages/local-data/src/index.js";

export function minor(text:string,allowZero=false):number{
 const t=text.trim();if(!t&&allowZero)return 0;
 if(!/^\d{1,14}(?:\.\d{1,2})?$/.test(t))throw Error("Enter a valid INR amount with at most two decimal places.");
 const [whole,fraction=""]=t.split(".");const n=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,"0"));
 if(n>BigInt(Number.MAX_SAFE_INTEGER)||(!allowZero&&n===0n))throw Error("Amount outside supported range.");
 return Number(n);
}
export function decimal(n:number){return (BigInt(n)/100n).toString()+"."+String(BigInt(n)%100n).padStart(2,"0")}
export function text(data:FormData,name:string){const value=data.get(name);if(value===null)return "";if(typeof value!=="string")throw Error("Invalid field");return value}
export function today(){const now=new Date();return now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0")+"-"+String(now.getDate()).padStart(2,"0")}
export function expenseFromForm(g:Group,data:FormData,id:string):Expense{
 if(g.currency!=="INR")throw Error("Unsupported currency");
 const amount=minor(text(data,"total"));
 const payers=g.people.map((p,i)=>({personId:p.id,amount:minor(text(data,"payer-"+i),true)})).filter(a=>a.amount>0);
 const chosen=g.people.flatMap((p,i)=>data.has("include-"+i)?[{p,i}]:[]);
 const mode=text(data,"mode");
 if(mode!=="equal"&&mode!=="exact")throw Error("Invalid split method");
 const shares=mode==="equal"?equalSplit(amount,chosen.map(a=>a.p.id)):chosen.map(a=>({personId:a.p.id,amount:minor(text(data,"share-"+a.i),true)}));
 return {kind:"expense",id,description:text(data,"description").trim(),date:text(data,"date"),amount,payers,shares};
}
export function settlementFromForm(g:Group,data:FormData,id:string):Settlement{
 if(g.currency!=="INR")throw Error("Unsupported currency");
 return {kind:"settlement",id,from:text(data,"from"),to:text(data,"to"),amount:minor(text(data,"amount"))};
}
export function removable(g:Group,profileId:string,personId:string){
 return personId!==profileId&&!g.entries.some(e=>e.kind==="expense"?[...e.payers,...e.shares].some(a=>a.personId===personId):e.from===personId||e.to===personId);
}
