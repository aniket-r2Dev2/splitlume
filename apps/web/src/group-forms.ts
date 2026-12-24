import {equalSplit,weightedSplit,percentageSplit,adjustmentSplit,type Expense,type Settlement} from "../../../packages/ledger/src/index.js";
import {activePeople,canRemoveMember,type Group} from "../../../packages/local-data/src/index.js";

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
export function shareWeight(value:string):number{
 const t=value.trim();
 if(!/^\d{1,9}$/.test(t)||Number(t)<1)throw Error("Enter a positive whole number of shares (up to 999999999).");
 return Number(t);
}
export function expenseFromForm(g:Group,data:FormData,id:string):Expense{
 if(g.currency!=="INR")throw Error("Unsupported currency");
 const amount=minor(text(data,"total"));
 const people=activePeople(g);
 const payers=people.map((p,i)=>({personId:p.id,amount:minor(text(data,"payer-"+i),true)})).filter(a=>a.amount>0);
 const chosen=people.flatMap((p,i)=>data.has("include-"+i)?[{p,i}]:[]);
 const mode=text(data,"mode");
 if(!["equal","exact","percentage","weighted","adjustment"].includes(mode))throw Error("Invalid split method");
 const shares=mode==="equal"?equalSplit(amount,chosen.map(a=>a.p.id)):
 mode==="percentage"?percentageSplit(amount,chosen.map(a=>({personId:a.p.id,weight:minor(text(data,"percent-"+a.i))}))):
 mode==="adjustment"?adjustmentSplit(amount,chosen.map(a=>({personId:a.p.id,amount:minor(text(data,"extra-"+a.i),true)}))):
 mode==="weighted"?weightedSplit(amount,chosen.map(a=>({personId:a.p.id,weight:shareWeight(text(data,"weight-"+a.i))}))):
 chosen.map(a=>({personId:a.p.id,amount:minor(text(data,"share-"+a.i),true)}));
 return {kind:"expense",id,description:text(data,"description").trim(),date:text(data,"date"),amount,payers,shares};
}
export function settlementFromForm(g:Group,data:FormData,id:string):Settlement{
 if(g.currency!=="INR")throw Error("Unsupported currency");
 const from=text(data,"from"),to=text(data,"to"),people=activePeople(g);
 if(!people.some(p=>p.id===from)||!people.some(p=>p.id===to))throw Error("Settlement requires active members");
 return {kind:"settlement",id,from,to,amount:minor(text(data,"amount"))};
}
export function removable(g:Group,profileId:string,personId:string){
 return canRemoveMember(g,profileId,personId);
}
