import test from "node:test";
import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Overview,Activity} from "../.test-build/apps/web/src/views.js";
import {formatAmount,balanceTotals,activityRows} from "../.test-build/apps/web/src/presentation.js";
const profile={id:"a",name:"<Alice>"};
const people=[profile,{id:"b",name:"Bob"}];
function group(id,currency,payer,amount){
 return {id,name:"<"+id+">",currency,people,entries:[{id:"same",kind:"expense",description:"<script>alert(1)</script>",amount,payers:[{personId:payer,amount}],shares:[{personId:payer==="a"?"b":"a",amount}]}]};
}
const snapshot={profile,groups:[group("g1","INR","a",10001),group("g2","INR","b",2500),group("g3","USD","a",300)]};
test("exact minor-unit formatting preserves large and negative integers",()=>{
 assert.equal(formatAmount(9007199254740993n,"INR"),"₹9,00,71,99,25,47,409.93");
 assert.equal(formatAmount(-1n,"INR"),"−₹0.01");
 assert.equal(formatAmount(0n,"INR"),"₹0.00");
 assert.equal(formatAmount(300n,"USD"),"USD 300 minor units");
});
test("balance totals remain separate by currency and preserve owed/owes",()=>{
 assert.deepEqual([...balanceTotals(snapshot)],[["INR",{owed:10001n,owes:2500n}],["USD",{owed:300n,owes:0n}]]);
 const html=renderToStaticMarkup(createElement(Overview,{snapshot}));
 assert.ok(html.includes("₹75.01"));assert.ok(html.includes("You are owed: ₹100.01"));assert.ok(html.includes("You owe: ₹25.00"));
 assert.ok(html.includes("USD 300 minor units"));assert.ok(html.includes("&lt;Alice&gt;"));
});
test("activity retains order, distinct group keys and escapes user data",()=>{
 const rows=activityRows(snapshot);
 assert.equal(new Set(rows.map(row=>row.key)).size,3);
 assert.deepEqual(rows.map(row=>row.group),["<g1>","<g2>","<g3>"]);
 const html=renderToStaticMarkup(createElement(Activity,{snapshot}));
 assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));assert.ok(!html.includes("<script>"));
 assert.equal((html.match(/<li>/g)||[]).length,3);
});
test("empty states and settled balance are rendered correctly",()=>{
 const empty={profile,groups:[]};
 assert.ok(renderToStaticMarkup(createElement(Overview,{snapshot:empty})).includes("No balances yet."));
 assert.ok(renderToStaticMarkup(createElement(Activity,{snapshot:empty})).includes("No recorded entries yet."));
 const g=group("g","INR","a",101);
 g.entries.push({id:"settle",kind:"settlement",from:"b",to:"a",amount:101});
 assert.deepEqual([...balanceTotals({profile,groups:[g]})],[["INR",{owed:0n,owes:0n}]]);
 assert.equal(activityRows({profile,groups:[g]})[1].description,"Settlement");
});

test("archived groups remain in dashboard totals and activity without altering financial values",()=>{
 const archived={...snapshot,groups:snapshot.groups.map((g,i)=>i===0?{...g,archived:true}:g)};
 assert.deepEqual([...balanceTotals(archived)],[...balanceTotals(snapshot)]);
 assert.deepEqual(activityRows(archived),activityRows(snapshot));
 assert.ok(renderToStaticMarkup(createElement(Overview,{snapshot:archived})).includes("You are owed: ₹100.01"));
});
