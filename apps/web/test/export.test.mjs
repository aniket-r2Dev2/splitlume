import test from "node:test";
import assert from "node:assert/strict";
import {csvExport,jsonExport} from "../.test-build/apps/web/src/export.js";
const snapshot={profile:{id:"a",name:"Alice"},groups:[{id:"g",name:"=1+1",currency:"INR",people:[{id:"a",name:'A,"quoted"'},{id:"b",name:"Bob"}],entries:[{id:"e",kind:"expense",description:" +SUM(1,2)",date:"2026-12-05",amount:101,payers:[{personId:"a",amount:101}],shares:[{personId:"a",amount:50},{personId:"b",amount:51}]},{id:"s",kind:"settlement",from:"b",to:"a",amount:51}]}]};
test("JSON preserves exact snapshot",()=>assert.deepEqual(JSON.parse(jsonExport(snapshot)),{version:1,kind:"splitlume-export",snapshot}));
test("CSV preserves integer allocations, quotes fields and neutralizes formulas",()=>{
 const csv=csvExport(snapshot);assert.equal(csv.trimEnd().split("\r\n").length,6);
 assert.ok(csv.includes('"\'=1+1"'));assert.ok(csv.includes('"\' +SUM(1,2)"'));assert.ok(csv.includes('"A,""quoted"""'));
 assert.ok(csv.includes('"share","b","Bob","51"'));assert.ok(csv.includes('"from","b","Bob","51"'));
});

test("archived group status survives JSON export and its allocations remain in CSV",()=>{
 const archived={...snapshot,groups:snapshot.groups.map(g=>({...g,archived:true}))};
 assert.deepEqual(JSON.parse(jsonExport(archived)).snapshot,archived);
 assert.equal(csvExport(archived),csvExport(snapshot));
});

test("friend identity is preserved in JSON and one-to-one allocations reconcile in existing CSV format",()=>{
 const friend={...snapshot,groups:snapshot.groups.map(g=>({...g,friend:true,name:"Bob",people:[snapshot.profile,g.people[1]]}))};
 assert.deepEqual(JSON.parse(jsonExport(friend)).snapshot,friend);
 const csv=csvExport(friend);
 assert.equal(csv.trimEnd().split("\r\n").length,6);
 assert.ok(csv.includes('"share","b","Bob","51"'));assert.ok(csv.includes('"from","b","Bob","51"'));
});

test("departed participant metadata survives JSON without changing historical CSV allocations",()=>{
 const departed={...snapshot,groups:snapshot.groups.map(g=>({...g,people:g.people.map(p=>p.id==="b"?{...p,departed:true}:p)}))};
 assert.deepEqual(JSON.parse(jsonExport(departed)).snapshot,departed);
 assert.equal(csvExport(departed),csvExport(snapshot));
});
