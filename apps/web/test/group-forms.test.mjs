import test from "node:test";
import assert from "node:assert/strict";
import {minor,decimal,shareWeight,expenseFromForm,settlementFromForm,removable} from "../.test-build/apps/web/src/group-forms.js";
import {balances} from "../.test-build/packages/ledger/src/index.js";
const group={id:"g",name:"Trip",currency:"INR",people:[{id:"a",name:"Owner"},{id:"b",name:"Alex"},{id:"c",name:"Unused"}],entries:[]};
const fields=values=>{const f=new FormData();for(const [k,v] of Object.entries(values))f.set(k,v);return f};
const input={total:"100.01",description:" Dinner ",date:"2026-12-08",mode:"equal","payer-0":"100.01","include-0":"on","include-1":"on"};
test("minor-unit conversion rejects unsupported or unsafe amounts",()=>{
 assert.equal(minor("100.01"),10001);assert.equal(decimal(10001),"100.01");assert.equal(minor("",true),0);
 assert.equal(minor("90071992547409.91"),Number.MAX_SAFE_INTEGER);
 for(const bad of ["0","-1","1e3","0.001","90071992547409.92","1,000","NaN",""])assert.throws(()=>minor(bad));
});
test("equal split uses only selected participants and preserves odd cents",()=>{
 const e=expenseFromForm(group,fields(input),"e");assert.equal(e.description,"Dinner");
 assert.deepEqual(e.shares,[{personId:"a",amount:5001},{personId:"b",amount:5000}]);
 assert.deepEqual([...balances(["a","b","c"],[e])],[["a",5000],["b",-5000],["c",0]]);
});
test("exact allocation supports multiple payers and rejects unreconciled ledger entries",()=>{
 const d={...input,total:"120.00",mode:"exact","payer-0":"70","payer-1":"50","share-0":"60","share-1":"60","share-2":"999"};
 const e=expenseFromForm(group,fields(d),"e");
 assert.deepEqual(e.shares,[{personId:"a",amount:6000},{personId:"b",amount:6000}]);
 assert.equal(balances(["a","b","c"],[e]).get("a"),1000);
 assert.throws(()=>balances(["a","b","c"],[expenseFromForm(group,fields({...d,"share-1":"59"}),"e")]));
 assert.throws(()=>expenseFromForm(group,fields({...d,mode:"unknown"}),"e"));
});
test("settlements and participant removal maintain ledger constraints",()=>{
 const expense=expenseFromForm(group,fields(input),"e");
 const settlement=settlementFromForm(group,fields({from:"b",to:"a",amount:"50"}),"s");
 assert.equal(balances(["a","b","c"],[expense,settlement]).get("b"),0);
 assert.ok(!removable({...group,entries:[expense]},"a","b"));
 assert.ok(!removable(group,"a","a"));assert.ok(removable({...group,entries:[expense,settlement]},"a","c"));
 assert.throws(()=>settlementFromForm({...group,currency:"USD"},fields({from:"b",to:"a",amount:"50"}),"s"));
 assert.throws(()=>balances(["a","b","c"],[settlementFromForm(group,fields({from:"a",to:"a",amount:"1"}),"s")]));
});

test("percentage and weighted form inputs resolve to reconciled exact allocations",()=>{
 const p=expenseFromForm(group,fields({...input,mode:"percentage","percent-0":"60.00","percent-1":"40.00","percent-2":"99"}),"p");
 assert.deepEqual(p.shares,[{personId:"a",amount:6001},{personId:"b",amount:4000}]);
 const w=expenseFromForm(group,fields({...input,mode:"weighted","weight-0":"3","weight-1":"2","weight-2":"999"}),"w");
 assert.deepEqual(w.shares,p.shares);assert.equal(balances(["a","b","c"],[w]).get("b"),-4000);
 assert.throws(()=>expenseFromForm(group,fields({...input,mode:"percentage","percent-0":"60","percent-1":"39"}),"p"));
 for(const v of ["0","-1","1.5","1e3","1000000000",""])assert.throws(()=>shareWeight(v));
});

test("adjusted expenses conserve totals and ignore excluded extras",()=>{
 const e=expenseFromForm(group,fields({...input,mode:"adjustment","extra-0":"20.00","extra-1":"","extra-2":"999"}),"e");
 assert.deepEqual(e.shares,[{personId:"a",amount:6001},{personId:"b",amount:4000}]);
 assert.equal(balances(["a","b","c"],[e]).get("b"),-4000);
 for(const extra of ["100.02","-1","1.001","1e3"])assert.throws(()=>expenseFromForm(group,fields({...input,mode:"adjustment","extra-0":extra}),"e"));
});

test("departed participants are excluded from all expense splits and settlement selectors",()=>{
 const g={...group,people:[group.people[0],{...group.people[1],departed:true},group.people[2]]};
 for(const [mode,extra] of [
  ["equal",{}],["exact",{"share-0":"50.01","share-1":"50.00"}],
  ["percentage",{"percent-0":"50","percent-1":"50"}],["weighted",{"weight-0":"1","weight-1":"1"}],
  ["adjustment",{"extra-0":"0","extra-1":"0"}]
 ]){
  const e=expenseFromForm(g,fields({...input,mode,...extra,"include-2":"on","payer-2":"99"}),"e");
  assert.deepEqual(e.shares,[{personId:"a",amount:5001},{personId:"c",amount:5000}]);
  assert.equal(e.payers.some(a=>a.personId==="b"),false);
 }
 assert.throws(()=>settlementFromForm(g,fields({from:"b",to:"a",amount:"1.00"}),"s"),/active members/);
 assert.throws(()=>settlementFromForm(g,fields({from:"a",to:"b",amount:"1.00"}),"s"),/active members/);
 assert.equal(settlementFromForm(g,fields({from:"c",to:"a",amount:"1.00"}),"s").from,"c");
 assert.ok(!removable(g,"a","b"));assert.ok(!removable(g,"a","missing"));
});
