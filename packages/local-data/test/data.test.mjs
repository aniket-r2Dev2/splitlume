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

test("one-to-one ledgers preserve stable identities, exact balances, archive and durable undo",async t=>{
 const {store,repo}=await fixture(t);
 const owner=repo.current().profile;
 await repo.createFriend("Alex");
 const friend=repo.current().groups[0], other=friend.people[1];
 assert.deepEqual(friend,{id:friend.id,name:"Alex",currency:"INR",people:[owner,other],entries:[],friend:true});
 assert.notEqual(owner.id,other.id);
 const raw=store.raw;
 for(const name of [""," "," padded","x".repeat(121),"alex"])await assert.rejects(repo.createFriend(name));
 await assert.rejects(repo.changeGroup(friend.id,g=>g.people.push({id:"third",name:"Third"})),/Friend ledger identity/);
 await assert.rejects(repo.changeGroup(friend.id,g=>{delete g.friend}),/Friend ledger identity/);
 await assert.rejects(repo.changeGroup(friend.id,g=>g.people[1].id="replacement"),/Friend ledger identity/);
 await assert.rejects(repo.setDirectRepayments(friend.id,true),/Friend ledgers/);
 assert.equal(store.raw,raw);
 await repo.change(s=>s.groups.push({...group,name:"Alex"})); // Same-named group remains distinct.
 await repo.changeGroup(friend.id,g=>g.entries.push({kind:"expense",id:"expense",amount:1001,payers:[{personId:owner.id,amount:1001}],shares:[{personId:owner.id,amount:501},{personId:other.id,amount:500}]}));
 await repo.changeGroup(friend.id,g=>g.entries.push({kind:"settlement",id:"partial",from:other.id,to:owner.id,amount:200}));
 assert.equal(balances([owner.id,other.id],repo.current().groups[0].entries).get(owner.id),300);
 await assert.rejects(repo.deleteGroup(friend.id),/Settle all/);
 await repo.renameGroup(friend.id,"Alex updated");await repo.renameProfile("Renamed owner");
 const renamed=repo.current().groups[0];
 assert.equal(renamed.name,"Alex updated");assert.deepEqual(renamed.people,[{id:owner.id,name:"Renamed owner"},{id:other.id,name:"Alex updated"}]);
 assert.equal(renamed.entries.length,2);
 await repo.setGroupArchived(friend.id,true);
 await assert.rejects(repo.createFriend("ALEX UPDATED"),/already exists/);
 await assert.rejects(repo.changeGroup(friend.id,g=>g.entries=[]),/Restore archived/);
 const archived=repo.current();
 const backup=await repo.backup();assert.ok(!backup.includes("Alex updated"));
 const restored=new LocalRepository(new Store());t.after(()=>restored.lock());
 await restored.restore(backup,pass);await restored.unlock(pass);assert.deepEqual(restored.current(),archived);
 const next=new LocalRepository(store);t.after(()=>next.lock());await next.unlock(pass);
 assert.deepEqual(next.current(),archived);
 await next.setGroupArchived(friend.id,false);
 await next.changeGroup(friend.id,g=>g.entries.push({kind:"settlement",id:"full",from:other.id,to:owner.id,amount:300}));
 const settled=next.current();assert.ok(isGroupSettled(settled.groups[0]));
 await next.deleteGroup(friend.id);assert.equal(next.current().groups.length,1);
 await next.undo();assert.deepEqual(next.current(),settled);
});

test("friend schema rejects malformed current and undo ledgers without rejecting historical regular groups",()=>{
 const profile={id:"a",name:"Alice"};
 const friend={...group,name:"Bob",friend:true};
 const current={profile,groups:[friend]};
 const base={version:1,current,undo:[]};
 assert.ok(validateLocalData(base));
 assert.ok(validateLocalData({...base,current:{profile,groups:[group]},undo:[current]}));
 const malformed=[
  {...friend,friend:false},{...friend,friend:null},{...friend,friend:"true"},{...friend,friend:undefined},
  {...friend,currency:"USD"},{...friend,directRepayments:true},
  {...friend,people:[profile]},{...friend,people:[...friend.people,{id:"c",name:"Third"}]},
  {...friend,people:[{id:"other",name:"Alice"},friend.people[1]]},
  {...friend,people:[{id:"a",name:"Wrong"},friend.people[1]]},
  {...friend,people:[friend.people[1],profile]},
  {...friend,people:[profile,{id:"a",name:"Bob"}]},
  {...friend,name:"Not Bob"},
  {...friend,entries:[{kind:"settlement",id:"invalid",from:"c",to:"a",amount:100}]}
 ];
 for(const g of malformed){
  assert.equal(validateLocalData({...base,current:{profile,groups:[g]}}),false);
  assert.equal(validateLocalData({...base,undo:[{profile,groups:[g]}]}),false);
 }
 const duplicates=[{...friend,id:"duplicate"},{...friend,id:"duplicate",name:"BOB",people:[profile,{id:"new",name:"BOB"}]}];
 for(const duplicate of duplicates)assert.equal(validateLocalData({...base,current:{profile,groups:[friend,duplicate]}}),false);
});

test("settled member departure retains history and identity, blocks mutations, supports reactivation and undo",async t=>{
 const {store,repo}=await fixture(t);
 const owner=repo.current().profile, friend={id:"departing",name:"Departing"}, other={id:"remaining",name:"Remaining"};
 const g={id:"departure",name:"Trip",currency:"INR",people:[owner,friend,other,{id:"unused",name:"Unused"}],entries:[
  {kind:"expense",id:"old",description:"Dinner",amount:1001,payers:[{personId:owner.id,amount:1001}],shares:[{personId:owner.id,amount:501},{personId:friend.id,amount:500}]}
 ]};
 await repo.change(d=>d.groups.push(g));
 const initial=store.raw;
 await assert.rejects(repo.setMemberDeparted(g.id,friend.id,true),/Clear all member obligations/);
 await assert.rejects(repo.setMemberDeparted(g.id,owner.id,true),/Invalid member departure/);
 await assert.rejects(repo.setMemberDeparted(g.id,"absent",true),/Invalid member departure/);
 await assert.rejects(repo.removeUnusedMember(g.id,friend.id),/cannot be removed/);
 assert.equal(store.raw,initial);
 await repo.removeUnusedMember(g.id,"unused");
 await repo.changeGroup(g.id,x=>x.entries.push({kind:"settlement",id:"settled",from:friend.id,to:owner.id,amount:500}));
 const before=repo.current();
 await repo.setMemberDeparted(g.id,friend.id,true);
 const departed=repo.current();
 assert.deepEqual(departed.groups[0].entries,before.groups[0].entries);
 assert.deepEqual(departed.groups[0].people[1],{...friend,departed:true});
 assert.equal(balances(departed.groups[0].people.map(p=>p.id),departed.groups[0].entries).get(friend.id),0);
 const raw=store.raw;
 const mutate=[
  x=>x.entries[0].description="rewritten",
  x=>x.entries=[],
  x=>x.entries.reverse(),
  x=>x.entries.push({kind:"expense",id:"new",amount:1,payers:[{personId:friend.id,amount:1}],shares:[{personId:friend.id,amount:1}]}),
  x=>{delete x.people[1].departed;x.entries=[]},
  x=>x.people[1].name="different"
 ];
 for(const edit of mutate)await assert.rejects(repo.changeGroup(g.id,edit),/departed|Departed|reactivation/);
 await assert.rejects(repo.changeGroup(g.id,x=>{delete x.people[1].departed}),/explicit member/);
 await assert.rejects(repo.changeGroup(g.id,x=>x.id="replacement"),/Group identity/);
 await assert.rejects(repo.change(d=>{d.groups=[]}),/settled ledger deletion/);
 await assert.rejects(repo.removeUnusedMember(g.id,friend.id),/cannot be removed/);
 await assert.rejects(repo.setMemberDeparted(g.id,friend.id,true),/Invalid member departure/);
 await assert.rejects(repo.change(d=>{d.groups[0].entries[0].description="bypass"}),/read-only/);
 assert.equal(store.raw,raw);
 await repo.changeGroup(g.id,x=>x.entries.push({kind:"expense",id:"active",amount:100,payers:[{personId:owner.id,amount:100}],shares:[{personId:other.id,amount:100}]}));
 await repo.setDirectRepayments(g.id,true);
 await repo.setGroupArchived(g.id,true);
 await assert.rejects(repo.setMemberDeparted(g.id,friend.id,false),/Invalid member departure/);
 const archived=repo.current(),backup=await repo.backup();
 const restored=new LocalRepository(new Store());t.after(()=>restored.lock());await restored.restore(backup,pass);await restored.unlock(pass);assert.deepEqual(restored.current(),archived);
 const next=new LocalRepository(store);t.after(()=>next.lock());await next.unlock(pass);assert.deepEqual(next.current(),archived);
 await next.undo();assert.equal(next.current().groups[0].archived,undefined);
 await next.setMemberDeparted(g.id,friend.id,false);
 assert.deepEqual(next.current().groups[0].people[1],friend);
 await next.changeGroup(g.id,x=>x.entries[0].description="corrected");
 assert.equal(next.current().groups[0].entries[0].description,"corrected");
 await next.undo();await next.undo();assert.equal(next.current().groups[0].people[1].departed,true);
 await assert.rejects(next.deleteGroup(g.id),/Settle all/);
 await next.changeGroup(g.id,x=>x.entries.push({kind:"settlement",id:"finish",from:other.id,to:owner.id,amount:100}));
 const final=next.current();await next.deleteGroup(g.id);assert.equal(next.current().groups.length,0);
 await next.undo();assert.deepEqual(next.current(),final);
});

test("zero net circular obligations prevent departure in simplified and direct mode",async t=>{
 const {store,repo}=await fixture(t);
 const owner=repo.current().profile;
 const g={id:"circle",name:"Circle",currency:"INR",people:[owner,{id:"b",name:"B"},{id:"c",name:"C"}],entries:[
  {kind:"settlement",id:"s1",from:owner.id,to:"b",amount:100},
  {kind:"settlement",id:"s2",from:"b",to:"c",amount:100},
  {kind:"settlement",id:"s3",from:"c",to:owner.id,amount:100}
 ]};
 await repo.change(d=>d.groups.push(g));
 assert.ok(isGroupSettled(repo.current().groups[0]));
 let raw=store.raw;
 await assert.rejects(repo.setMemberDeparted(g.id,"b",true),/Clear all member obligations/);assert.equal(store.raw,raw);
 await repo.setDirectRepayments(g.id,true);
 raw=store.raw;
 await assert.rejects(repo.setMemberDeparted(g.id,"b",true),/Clear all member obligations/);assert.equal(store.raw,raw);
 await repo.changeGroup(g.id,x=>x.entries.push({kind:"settlement",id:"s4",from:"b",to:owner.id,amount:100},{kind:"settlement",id:"s5",from:"c",to:"b",amount:100}));
 await repo.setMemberDeparted(g.id,"b",true);
 assert.equal(repo.current().groups[0].people[1].departed,true);
 assert.equal(isGroupSettled(repo.current().groups[0]),false); // Other pair still owes.
 await repo.createFriend("One-to-one");
 const friend=repo.current().groups.at(-1);
 await assert.rejects(repo.setMemberDeparted(friend.id,friend.people[1].id,true),/Invalid member departure/);
});

test("departed flags strictly validate current and undo snapshots, including owner and outstanding debt",()=>{
 const profile={id:"a",name:"Alice"};
 const valid={...group,people:[profile,{...group.people[1],departed:true}],entries:[expense,{kind:"settlement",id:"s",from:"b",to:"a",amount:500}]};
 const current={profile,groups:[valid]},base={version:1,current,undo:[]};
 assert.ok(validateLocalData(base));
 for(const g of [
  ...[false,null,"true",undefined].map(departed=>({...valid,people:[profile,{...group.people[1],departed}]})),
  {...valid,people:[{...profile,departed:true},group.people[1]]},
  {...valid,people:[{...profile,departed:true},valid.people[1]]},
  {...valid,entries:[expense]},
  {...valid,friend:true,name:"Bob"},
  {...valid,people:[valid.people[1]],entries:[]}
 ]){
  assert.equal(validateLocalData({...base,current:{profile,groups:[g]}}),false);
  assert.equal(validateLocalData({...base,undo:[{profile,groups:[g]}]}),false);
 }
 assert.ok(validateLocalData({...base,undo:[{profile,groups:[group]}]}));
});

test("encrypted single-group transfer preserves ledger identity, exact balances, departure and local perspective",async t=>{
 const {repo:source}=await fixture(t),{store,repo:target}=await fixture(t);
 const owner=source.current().profile;
 const recipient={id:"member-b",name:"Recipient"},departed={id:"member-c",name:"Former"};
 const g={id:"share",name:"Shared trip",currency:"INR",people:[owner,recipient,{...departed,departed:true}],entries:[
  {kind:"expense",id:"expense",description:"Private dinner",amount:1001,payers:[{personId:owner.id,amount:1001}],shares:[{personId:owner.id,amount:501},{personId:recipient.id,amount:500}]},
  {kind:"expense",id:"former-history",amount:100,payers:[{personId:departed.id,amount:100}],shares:[{personId:owner.id,amount:100}]},
  {kind:"settlement",id:"settled",from:owner.id,to:departed.id,amount:100}
 ],directRepayments:true,archived:true};
 await source.change(d=>d.groups.push(g,{...group,id:"unshared",name:"Do not share"}));
 const transferPass="independent transfer passphrase",raw=await source.exportGroup(g.id,transferPass);
 assert.ok(!raw.includes("Private dinner"));assert.ok(!raw.includes("Do not share"));assert.ok(!raw.includes(transferPass));
 const before=store.raw;
 await assert.rejects(target.previewGroupImport(raw,"wrong passphrase value"));
 await assert.rejects(target.previewGroupImport(await source.backup(),pass));
 assert.equal(store.raw,before);
 const preview=await target.previewGroupImport(raw,transferPass);
 assert.deepEqual(preview.group,g);
 assert.deepEqual(preview.eligibleIds,[owner.id,recipient.id]);
 assert.equal(store.raw,before);assert.equal(target.current().groups.length,0);
 // Detached preview cannot alter what is committed.
 preview.group.name="tampered";preview.eligibleIds.push(departed.id);
 await assert.rejects(target.importGroup(preview.token,departed.id),/eligible/);
 const confirmed=await target.previewGroupImport(raw,transferPass);
 assert.equal(await target.importGroup(confirmed.token,recipient.id),g.id);
 const imported=target.current().groups[0];
 assert.deepEqual(imported,{...g,localMemberId:recipient.id});
 assert.equal(balances(imported.people.map(p=>p.id),imported.entries).get(recipient.id),-500);
 assert.equal(target.current().groups.length,1);
 await assert.rejects(target.previewGroupImport(raw,transferPass),/already exists/);
 await assert.rejects(target.importGroup(confirmed.token,recipient.id),/expired/);
 await target.setGroupArchived(g.id,false);
 await assert.rejects(target.setMemberDeparted(g.id,recipient.id,true),/Invalid member departure/);
 await assert.rejects(target.removeUnusedMember(g.id,recipient.id),/cannot be removed/);
 await assert.rejects(target.changeGroup(g.id,x=>delete x.localMemberId),/mapping cannot change/);
 const reexport=await target.exportGroup(g.id,transferPass);
 const {repo:third}=await fixture(t);const onward=await third.previewGroupImport(reexport,transferPass);
 const expected=structuredClone(g);delete expected.archived;assert.deepEqual(onward.group,expected);
 const backup=await target.backup();
 const restored=new LocalRepository(new Store());t.after(()=>restored.lock());
 await restored.restore(backup,pass);await restored.unlock(pass);assert.deepEqual(restored.current(),target.current());
 await restored.undo();await restored.undo();assert.equal(restored.current().groups.length,0);
 const reopened=new LocalRepository(store);t.after(()=>reopened.lock());await reopened.unlock(pass);
 assert.equal(reopened.current().groups[0].localMemberId,recipient.id);
});

test("transfer preview is cancelled on lock, explicit cancellation, mutation and stale concurrent writes",async t=>{
 const {store,repo}=await fixture(t),{repo:source}=await fixture(t);
 await source.change(d=>d.groups.push(group));
 const phrase="separate transfer passphrase",raw=await source.exportGroup("g",phrase);
 const preview=await repo.previewGroupImport(raw,phrase);repo.cancelGroupImport();
 await assert.rejects(repo.importGroup(preview.token,"b"),/expired/);
 const pending=repo.previewGroupImport(raw,phrase);repo.cancelGroupImport();
 await assert.rejects(pending,/cancelled/);
 const next=await repo.previewGroupImport(raw,phrase);repo.lock();
 await assert.rejects(repo.importGroup(next.token,"b"),/locked/);
 await repo.unlock(pass);
 const changed=await repo.previewGroupImport(raw,phrase);
 await repo.renameProfile("Renamed");await assert.rejects(repo.importGroup(changed.token,"b"),/expired/);
 const stale=await repo.previewGroupImport(raw,phrase);
 const other=new LocalRepository(store);t.after(()=>other.lock());await other.unlock(pass);await other.renameProfile("Concurrent");
 const last=store.raw;
 await assert.rejects(repo.importGroup(stale.token,"b"),/Concurrent/);assert.equal(store.raw,last);assert.equal(repo.unlocked,false);
 await repo.unlock(pass);assert.equal(repo.current().groups.length,0);
 // A foreign file authenticated under the group domain but malformed still fails validation.
 const {encryptGroupSnapshot}=await import("../dist/vault/src/index.js");
 const bad=await encryptGroupSnapshot(phrase,{version:1,kind:"splitlume-group-snapshot",group:{...group,localMemberId:"b"}},()=>true);
 await assert.rejects(repo.previewGroupImport(bad,phrase));
 assert.equal(store.raw,last);
});

test("portable snapshot schema and local member mapping reject malformed identities, formats and bounds",async t=>{
 const {validateGroupSnapshot}=await import("../dist/local-data/src/index.js");
 const envelope={version:1,kind:"splitlume-group-snapshot",group};
 assert.ok(validateGroupSnapshot(envelope));
 for(const data of [{...envelope,version:2},{...envelope,kind:"backup"},{...envelope,extra:true},
  {...envelope,group:{...group,friend:true}}, {...envelope,group:{...group,localMemberId:"b"}},
  {...envelope,group:{...group,people:Array.from({length:201},(_,i)=>({id:String(i),name:"Person"}))}},
  {...envelope,group:{...group,entries:Array(10001).fill(expense)}},
  {...envelope,group:{...group,entries:[{...expense,amount:1000}]}}])assert.equal(validateGroupSnapshot(data),false);
 const profile={id:"viewer",name:"Viewer"};
 const data={version:1,current:{profile,groups:[{...group,localMemberId:"b"}]},undo:[]};
 assert.ok(validateLocalData(data));
 for(const localMemberId of [null,false,undefined,"viewer","unknown",""]){
  assert.equal(validateLocalData({...data,current:{profile,groups:[{...group,localMemberId}]}}),false);
 }
 assert.equal(validateLocalData({...data,current:{profile:group.people[0],groups:data.current.groups}}),false);
 assert.equal(validateLocalData({...data,current:{profile,groups:[{...group,localMemberId:"b",people:[group.people[0],{...group.people[1],departed:true}]}]}}),false);
 const {repo}=await fixture(t);await repo.createFriend("Private friend");
 await assert.rejects(repo.exportGroup(repo.current().groups[0].id,"separate transfer passphrase"),/not portable/);
 const owner=repo.current().profile;
 await repo.change(d=>d.groups.push({...group,id:"same-profile",people:[owner,group.people[1]]}));
 const raw=await repo.exportGroup("same-profile","separate transfer passphrase");
 await repo.deleteGroup("same-profile");
 const preview=await repo.previewGroupImport(raw,"separate transfer passphrase");
 assert.deepEqual(preview.eligibleIds,[owner.id]);
 await assert.rejects(repo.importGroup(preview.token,"b"),/eligible/);
 const again=await repo.previewGroupImport(raw,"separate transfer passphrase");
 await repo.importGroup(again.token,owner.id);assert.equal(repo.current().groups.at(-1).localMemberId,undefined);
});
