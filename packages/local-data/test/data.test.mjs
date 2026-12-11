import test from "node:test";
import assert from "node:assert/strict";
import { LocalRepository, validateLocalData, isGroupSettled } from "../dist/local-data/src/index.js";
import { balances, equalSplit } from "../dist/ledger/src/index.js";
class Store { raw=null; async read(){return this.raw} async compareAndSwap(old,next){if(old!==this.raw)return false;this.raw=next;return true} }
const pass="a long unique test password";
const group={id:"g",name:"Trip",currency:"INR",people:[{id:"a",name:"Alice"},{id:"b",name:"Bob"}],entries:[]};
const expense={id:"e",kind:"expense",amount:1001,payers:[{personId:"a",amount:1001}],shares:equalSplit(1001,["a","b"])};
async function fixture(t){const store=new Store();const repo=new LocalRepository(store);t.after(()=>repo.lock());await repo.create(pass,"Private profile");return {store,repo}}
test("profile, groups, expenses and settlement persist; undo survives reload",async t=>{
 const {store,repo}=await fixture(t);
 await repo.change(s=>s.groups.push(group));
 await repo.change(s=>s.groups[0].entries.push(expense));
 await repo.change(s=>s.groups[0].entries.push({id:"s",kind:"settlement",from:"b",to:"a",amount:200}));
 assert.deepEqual([...balances(["a","b"],repo.current().groups[0].entries)],[["a",300],["b",-300]]);
 const next=new LocalRepository(store);t.after(()=>next.lock());await next.unlock(pass);
 await next.undo();
 assert.deepEqual([...balances(["a","b"],next.current().groups[0].entries)],[["a",500],["b",-500]]);
 await next.undo();assert.equal(next.current().groups[0].entries.length,0);
 await next.undo();assert.equal(next.current().groups.length,0);
 await assert.rejects(next.undo(),/Nothing/);
});
test("invalid changes never persist and snapshots are detached",async t=>{
 const {store,repo}=await fixture(t);await repo.change(s=>s.groups.push(group));const raw=store.raw;
 const copy=repo.current();copy.groups[0].name="mutated";
 assert.equal(repo.current().groups[0].name,"Trip");
 await assert.rejects(repo.change(s=>s.groups[0].entries.push({...expense,amount:1})),/Invalid/);
 await assert.rejects(repo.change(s=>s.profile.id="changed"),/identity/);
 await assert.rejects(repo.change(s=>s.groups.push(group)),/Invalid/);
 assert.equal(store.raw,raw);
 let draft;await repo.change(s=>{draft=s;s.groups[0].name="Updated"});draft.groups[0].name="bad";
 assert.equal(repo.current().groups[0].name,"Updated");
});
test("concurrent stale session locks rather than losing data",async t=>{
 const {store,repo}=await fixture(t);const other=new LocalRepository(store);t.after(()=>other.lock());await other.unlock(pass);
 await repo.change(s=>s.profile.name="New");await assert.rejects(other.change(s=>s.profile.name="Stale"),/Concurrent/);
 assert.equal(other.unlocked,false);await other.unlock(pass);assert.equal(other.current().profile.name,"New");
});
test("backup restores encrypted profile and history; incorrect password preserves target",async t=>{
 const {repo}=await fixture(t);await repo.change(s=>s.groups.push(group));const backup=await repo.backup();assert.ok(!backup.includes("Private profile"));
 const target=new LocalRepository(new Store());t.after(()=>target.lock());await target.restore(backup,pass);
 assert.equal(target.unlocked,false);await target.unlock(pass);assert.equal(target.current().groups.length,1);
 await target.undo();assert.equal(target.current().groups.length,0);
 await assert.rejects(target.restore(backup,"incorrect passphrase",true));assert.equal(target.current().groups.length,0);
});
test("idle lock and explicit lock discard repository state",async t=>{
 const {store}=await fixture(t);const repo=new LocalRepository(store,30);t.after(()=>repo.lock());await repo.unlock(pass);
 await new Promise(r=>setTimeout(r,100));assert.equal(repo.unlocked,false);assert.throws(()=>repo.current(),/locked/);
 await repo.unlock(pass);repo.lock();await assert.rejects(repo.change(()=>{}),/locked/);
});
test("schema rejects unknown fields, version, duplicate people, invalid history",()=>{
 const base={version:1,current:{profile:{id:"p",name:"P"},groups:[group]},undo:[]};
 assert.equal(validateLocalData(base),true);
 for(const bad of [{...base,version:2},{...base,extra:1},{...base,current:{...base.current,groups:[{...group,people:[group.people[0],group.people[0]]}]}},{...base,undo:[{...base.current,profile:{id:"different",name:"P"}}]}]) assert.equal(validateLocalData(bad),false);
});
test("bounded history retains only twenty undo snapshots",async t=>{
 const {repo}=await fixture(t);for(let i=0;i<22;i++)await repo.change(s=>s.profile.name="Name "+i);
 for(let i=0;i<20;i++)await repo.undo();assert.equal(repo.current().profile.name,"Name 1");await assert.rejects(repo.undo(),/Nothing/);
});

test("rename propagates to group identity; erase requires current passphrase and rejects stale session",async t=>{
 const {store,repo}=await fixture(t);const id=repo.current().profile.id;
 await repo.change(s=>s.groups.push({...group,people:[s.profile],entries:[]}));
 await repo.renameProfile("Renamed");assert.equal(repo.current().groups[0].people[0].name,"Renamed");assert.equal(repo.current().profile.id,id);
 const stale=new LocalRepository(store);t.after(()=>stale.lock());await stale.unlock(pass);
 await repo.renameProfile("Latest");const before=store.raw;
 await assert.rejects(repo.erase("wrong test passphrase"));assert.equal(store.raw,before);
 await assert.rejects(stale.erase(pass),/Concurrent/);assert.equal(store.raw,before);
 const backup=await repo.backup();await repo.erase(pass);assert.equal(store.raw,null);assert.equal(repo.unlocked,false);
 await repo.restore(backup,pass);await repo.unlock(pass);assert.equal(repo.current().profile.name,"Latest");
});

test("group rename preserves identity and entries; deletion requires every balance settled and undo survives reload",async t=>{
 const {store,repo}=await fixture(t);
 await repo.change(s=>s.groups.push({...group,entries:[expense]},{...group,id:"other",name:"Other"}));
 const before=repo.current().groups[0];
 await repo.renameGroup("g","Renamed trip");
 assert.deepEqual(repo.current().groups[0],{...before,name:"Renamed trip"});
 const raw=store.raw;
 for(const name of [""," "," padded","x".repeat(121)])await assert.rejects(repo.renameGroup("g",name),/Invalid group name/);
 await assert.rejects(repo.renameGroup("missing","Name"),/Group missing/);
 assert.equal(isGroupSettled(repo.current().groups[0]),false);
 await assert.rejects(repo.deleteGroup("g"),/Settle all/);
 await assert.rejects(repo.deleteGroup("missing"),/Group missing/);
 assert.equal(store.raw,raw);
 await repo.change(s=>s.groups[0].entries.push({id:"s",kind:"settlement",from:"b",to:"a",amount:500}));
 const settled=repo.current().groups[0];assert.ok(isGroupSettled(settled));
 await repo.deleteGroup("g");assert.deepEqual(repo.current().groups.map(g=>g.id),["other"]);
 const next=new LocalRepository(store);t.after(()=>next.lock());await next.unlock(pass);
 assert.deepEqual(next.current().groups.map(g=>g.id),["other"]);
 await next.undo();assert.deepEqual(next.current().groups[0],settled);
 assert.equal(next.current().groups[1].id,"other");
 await next.deleteGroup("other");assert.deepEqual(next.current().groups.map(g=>g.id),["g"]);
 await next.undo();assert.deepEqual(next.current().groups.map(g=>g.id),["g","other"]);
});
test("settled check does not mistake net zero or a zero owner balance for all balances settled",()=>{
 const g={...group,people:[...group.people,{id:"c",name:"Charlie"}],entries:[{id:"e",kind:"expense",amount:100,payers:[{personId:"b",amount:100}],shares:[{personId:"c",amount:100}]}]};
 assert.equal(isGroupSettled(g),false);
 assert.equal(isGroupSettled({...g,entries:[]}),true);
});

test("legacy snapshots remain valid; archive flag is canonical in current and undo snapshots",()=>{
 const base={version:1,current:{profile:{id:"a",name:"Alice"},groups:[group]},undo:[]};
 assert.ok(validateLocalData(base));
 const archived={...group,archived:true};
 assert.ok(validateLocalData({...base,current:{...base.current,groups:[archived]},undo:[base.current]}));
 for(const value of [false,null,1,"true",undefined]){
  const malformed={...group,archived:value};
  assert.equal(validateLocalData({...base,current:{...base.current,groups:[malformed]}}),false);
  assert.equal(validateLocalData({...base,undo:[{...base.current,groups:[malformed]}]}),false);
 }
});
test("archive preserves debt, entries, encrypted backup and undo; mutations require restore",async t=>{
 const {store,repo}=await fixture(t);
 await repo.change(s=>s.groups.push({...group,entries:[expense]},{...group,id:"other"}));
 const before=repo.current();
 const oldBackup=await repo.backup();
 await repo.setGroupArchived("g",true);
 const archived=repo.current();
 assert.deepEqual(archived.groups[0],{...before.groups[0],archived:true});
 assert.deepEqual(archived.groups[1],before.groups[1]);
 assert.equal(isGroupSettled(archived.groups[0]),false);
 const raw=store.raw;
 await assert.rejects(repo.setGroupArchived("g",true),/Invalid archive transition/);
 await assert.rejects(repo.setGroupArchived("missing",true),/Group missing/);
 await assert.rejects(repo.setGroupArchived("g","false"),/Invalid archive transition/);
 await assert.rejects(repo.renameGroup("g","New name"),/Restore archived/);
 await assert.rejects(repo.changeGroup("g",g=>g.entries=[]),/Restore archived/);
 await assert.rejects(repo.deleteGroup("g"),/Restore archived/);
 assert.equal(store.raw,raw);
 const backup=await repo.backup();
 const restored=new LocalRepository(new Store());t.after(()=>restored.lock());
 await restored.restore(backup,pass);await restored.unlock(pass);
 assert.deepEqual(restored.current(),archived);
 await restored.undo();assert.deepEqual(restored.current(),before);
 await restored.restore(oldBackup,pass,true);await restored.unlock(pass);
 assert.deepEqual(restored.current(),before);
 const next=new LocalRepository(store);t.after(()=>next.lock());await next.unlock(pass);
 assert.deepEqual(next.current(),archived);
 await next.setGroupArchived("g",false);assert.deepEqual(next.current(),before);
 await next.undo();assert.deepEqual(next.current(),archived);
 await next.undo();assert.deepEqual(next.current(),before);
 await next.changeGroup("g",g=>g.entries.push({id:"s",kind:"settlement",from:"b",to:"a",amount:500}));
 assert.ok(isGroupSettled(next.current().groups[0]));
 await next.setGroupArchived("g",true);
 await assert.rejects(next.deleteGroup("g"),/Restore archived/);
 await next.setGroupArchived("g",false);await next.deleteGroup("g");
 assert.deepEqual(next.current().groups.map(g=>g.id),["other"]);
});

test("repayment preference is optional, strictly validated and preserved in encrypted undo and backup",async t=>{
 const {store,repo}=await fixture(t);
 const cycle={...group,people:[...group.people,{id:"c",name:"Charlie"}],entries:[{kind:"settlement",id:"s1",from:"a",to:"b",amount:100},{kind:"settlement",id:"s2",from:"b",to:"c",amount:100},{kind:"settlement",id:"s3",from:"c",to:"a",amount:100}]};
 await repo.change(s=>s.groups.push(cycle));
 const before=repo.current();
 assert.ok(isGroupSettled(before.groups[0]));
 const legacy=await repo.backup();
 await repo.setDirectRepayments("g",true);
 const direct=repo.current();
 assert.deepEqual(direct.groups[0],{...before.groups[0],directRepayments:true});
 assert.deepEqual([...balances(["a","b","c"],direct.groups[0].entries)],[["a",0],["b",0],["c",0]]);
 assert.equal(isGroupSettled(direct.groups[0]),false);
 const raw=store.raw;
 await assert.rejects(repo.deleteGroup("g"),/Settle all/);
 await assert.rejects(repo.setDirectRepayments("g",true),/Invalid repayment mode/);
 await assert.rejects(repo.setDirectRepayments("g","false"),/Invalid repayment mode/);
 assert.equal(store.raw,raw);
 for(const value of [false,null,1,"true",undefined]){
  const malformed={...direct,groups:[{...direct.groups[0],directRepayments:value}]};
  assert.equal(validateLocalData({version:1,current:malformed,undo:[]}),false);
  assert.equal(validateLocalData({version:1,current:direct,undo:[malformed]}),false);
 }
 const backup=await repo.backup();
 const restored=new LocalRepository(new Store());t.after(()=>restored.lock());
 await restored.restore(backup,pass);await restored.unlock(pass);assert.deepEqual(restored.current(),direct);
 await restored.undo();assert.deepEqual(restored.current(),before);
 await restored.restore(legacy,pass,true);await restored.unlock(pass);assert.deepEqual(restored.current(),before);
 const next=new LocalRepository(store);t.after(()=>next.lock());await next.unlock(pass);
 assert.deepEqual(next.current(),direct);
 await next.setGroupArchived("g",true);
 await assert.rejects(next.setDirectRepayments("g",false),/Restore archived/);
 await next.setGroupArchived("g",false);
 await next.setDirectRepayments("g",false);assert.deepEqual(next.current(),before);
 await next.undo();assert.deepEqual(next.current(),direct);
});
