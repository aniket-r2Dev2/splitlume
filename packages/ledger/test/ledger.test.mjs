import test from "node:test";
import assert from "node:assert/strict";
import { equalSplit, weightedSplit, percentageSplit, adjustmentSplit, balances, simplify, replaceEntry, removeEntry } from "../dist/index.js";
const people = ["a", "b", "c"];
const expense = { kind: "expense", id: "e", amount: 1000, payers: [{personId:"a",amount:600},{personId:"b",amount:400}], shares: equalSplit(1000, people) };
const settlement = (id, from, to, amount) => ({kind:"settlement", id, from, to, amount});
test("equal split conserves every minor unit and is deterministic", () => {
  assert.deepEqual(equalSplit(1000, ["c","a","b"]), [{personId:"a",amount:334},{personId:"b",amount:333},{personId:"c",amount:333}]);
  for (let total=1;total<=100;total++) for(let n=1;n<=20;n++) {
    const ids=Array.from({length:n},(_,i)=>String(i));
    const split=equalSplit(total,ids);
    assert.equal(split.reduce((sum,s)=>sum+s.amount,0),total);
    assert.deepEqual(split,equalSplit(total,[...ids].reverse()));
    assert.ok(Math.max(...split.map(s=>s.amount))-Math.min(...split.map(s=>s.amount))<=1);
  }
});
test("invalid split inputs", () => {
  for(const amount of [0,-1,1.1,Infinity,NaN,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>equalSplit(amount,people));
  for(const ids of [[],["a","a"],[""],[" a"]]) assert.throws(()=>equalSplit(1,ids));
});
test("multiple payers and exact shares",()=>assert.deepEqual([...balances(people,[expense])],[["a",266],["b",67],["c",-333]]));
test("partial then full settlement",()=>{
  assert.deepEqual([...balances(people,[expense,settlement("s","c","a",100)])],[["a",166],["b",67],["c",-233]]);
  const entries=[expense,settlement("s","c","a",100)];
  const transfers=simplify(balances(people,entries));
  assert.deepEqual([...balances(people,[...entries,...transfers.map((t,i)=>settlement("t"+i,t.from,t.to,t.amount))])],[["a",0],["b",0],["c",0]]);
});
test("settlement-only and empty ledgers",()=>{
  assert.deepEqual([...balances(people,[])],[["a",0],["b",0],["c",0]]);
  assert.deepEqual([...balances(people,[settlement("s","a","b",5)])],[["a",5],["b",-5],["c",0]]);
});
test("reject invalid ledger entries and duplicate IDs",()=>{
  for(const entries of [[expense,expense],[{...expense,amount:999}],[{...expense,payers:[]}],[{...expense,payers:[{personId:"x",amount:1000}]}],[{...expense,shares:[{personId:"a",amount:500},{personId:"a",amount:500}]}],[settlement("s","a","a",1)],[settlement("s","a","x",1)],[settlement("s","a","b",0)],[{...expense,kind:"other"}]]) assert.throws(()=>balances(people,entries));
  assert.throws(()=>balances(["a","a"],[]));
});
test("reject overflow; allow safe maximum equal split",()=>{
  const max=Number.MAX_SAFE_INTEGER;
  assert.equal(equalSplit(max,people).reduce((s,x)=>s+x.amount,0),max);
  assert.throws(()=>balances(people,[settlement("s","a","b",max),settlement("t","a","b",1)]));
});
test("simplification stable and conserves balances across deterministic generated cases",()=>{
  for(let i=1;i<=250;i++){
    const input=new Map([["a",i],["b",i%7],["c",-Math.floor(i/2)],["d",-(i+i%7-Math.floor(i/2))]]);
    const plan=simplify(input);
    assert.deepEqual(plan,simplify(new Map([...input].reverse())));
    const remaining=new Map(input);
    for(const t of plan){assert.ok(t.amount>0); remaining.set(t.from,remaining.get(t.from)+t.amount);remaining.set(t.to,remaining.get(t.to)-t.amount);}
    assert.ok([...remaining.values()].every(x=>x===0));
    assert.ok(plan.length<=input.size-1);
  }
  assert.throws(()=>simplify(new Map([["a",1]])));
  assert.throws(()=>simplify(new Map([["a",0.5],["b",-0.5]])));
  assert.deepEqual(simplify(new Map()),[]);
});
test("edit/delete return new snapshots; original can be restored",()=>{
  const original=Object.freeze([expense]);
  const edited=replaceEntry(original,{...expense,amount:3,payers:[{personId:"a",amount:3}],shares:equalSplit(3,people)});
  assert.deepEqual([...balances(people,edited)],[["a",2],["b",-1],["c",-1]]);
  assert.deepEqual(removeEntry(edited,"e"),[]);
  assert.equal(original[0].amount,1000);
  assert.throws(()=>removeEntry(original,"missing"));
  assert.throws(()=>replaceEntry(original,{...expense,id:"missing"}));
});
test("10,000 expenses reconcile",()=>{
  const entries=Array.from({length:10000},(_,i)=>({...expense,id:String(i)}));
  assert.deepEqual([...balances(people,entries)],[["a",2660000],["b",670000],["c",-3330000]]);
});

test("weighted and percentage splits conserve exact minor units and break ties deterministically",()=>{
 assert.deepEqual(weightedSplit(10000,[{personId:"b",weight:2},{personId:"a",weight:3}]),[{personId:"a",amount:6000},{personId:"b",amount:4000}]);
 assert.deepEqual(percentageSplit(101,[{personId:"b",weight:5000},{personId:"a",weight:5000}]),[{personId:"a",amount:51},{personId:"b",amount:50}]);
 for(let total=1;total<=100;total++)for(let n=1;n<=20;n++){
  const weights=Array.from({length:n},(_,i)=>({personId:String(i),weight:i+1}));
  const result=weightedSplit(total,weights);
  assert.equal(result.reduce((sum,a)=>sum+a.amount,0),total);
  assert.deepEqual(result,weightedSplit(total,[...weights].reverse()));
  for(const a of result){const w=weights.find(w=>w.personId===a.personId);assert.ok(Math.abs(a.amount-total*w.weight/(n*(n+1)/2))<1)}
 }
 const max=Number.MAX_SAFE_INTEGER;
 assert.equal(weightedSplit(max,[{personId:"a",weight:max},{personId:"b",weight:max-1}]).reduce((s,a)=>s+a.amount,0),max);
});
test("invalid weighted and percentage inputs are rejected",()=>{
 for(const weight of [0,-1,0.1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>weightedSplit(100,[{personId:"a",weight}]));
 assert.throws(()=>weightedSplit(100,[]));
 assert.throws(()=>weightedSplit(100,[{personId:"a",weight:1},{personId:"a",weight:2}]));
 assert.throws(()=>percentageSplit(100,[{personId:"a",weight:9999}]));
 assert.throws(()=>percentageSplit(100,[{personId:"a",weight:10001}]));
});

test("adjustments allocate extras then divide the remainder exactly",()=>{
 assert.deepEqual(adjustmentSplit(100000,[{personId:"b",amount:0},{personId:"a",amount:20000}]),[{personId:"a",amount:60000},{personId:"b",amount:40000}]);
 assert.deepEqual(adjustmentSplit(1,[{personId:"b",amount:0},{personId:"a",amount:1}]),[{personId:"a",amount:1},{personId:"b",amount:0}]);
 for(let total=1;total<=100;total++)for(let n=1;n<=20;n++){
  const extras=Array.from({length:n},(_,i)=>({personId:String(i),amount:i===0?Math.floor(total/3):0}));
  const result=adjustmentSplit(total,extras);
  assert.equal(result.reduce((sum,a)=>sum+a.amount,0),total);
  assert.deepEqual(result,adjustmentSplit(total,[...extras].reverse()));
  const base=result.map(a=>a.amount-extras.find(e=>e.personId===a.personId).amount);
  assert.ok(Math.min(...base)>=0&&Math.max(...base)-Math.min(...base)<=1);
 }
 const max=Number.MAX_SAFE_INTEGER;
 assert.equal(adjustmentSplit(max,[{personId:"a",amount:max-1},{personId:"b",amount:0}]).reduce((sum,a)=>sum+a.amount,0),max);
});
test("adjustments reject malformed inputs and excess extras",()=>{
 for(const amount of [-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>adjustmentSplit(100,[{personId:"a",amount}]));
 assert.throws(()=>adjustmentSplit(100,[]));
 assert.throws(()=>adjustmentSplit(100,[{personId:"a",amount:60},{personId:"b",amount:41}]));
 assert.throws(()=>adjustmentSplit(100,[{personId:"a",amount:0},{personId:"a",amount:1}]));
 assert.throws(()=>adjustmentSplit(0,[{personId:"a",amount:0}]));
 assert.throws(()=>adjustmentSplit(Number.MAX_SAFE_INTEGER,[{personId:"a",amount:Number.MAX_SAFE_INTEGER},{personId:"b",amount:1}]));
});
