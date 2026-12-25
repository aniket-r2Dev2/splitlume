import test from "node:test";
import assert from "node:assert/strict";
import { Vault } from "../dist/index.js";
class MemoryStore {
  raw = null;
  async read(){return this.raw}
  async compareAndSwap(expected,next){if(this.raw!==expected)return false;this.raw=next;return true}
}
const validate = x => !!x && typeof x === "object" && typeof x.name === "string" && Array.isArray(x.expenses) && x.expenses.every(n=>Number.isSafeInteger(n)&&n>=0);
const pass = "a long unique test passphrase";
const value = {name:"Private name",expenses:[123,456]};
async function fixture(){const store=new MemoryStore();const vault=new Vault(store,validate);await vault.create(pass,value);return {store,vault}}
test("encrypted creation, lock, reload and unlock",async()=>{
 const {store,vault}=await fixture();
 assert.equal(vault.unlocked,true);
 assert.ok(!store.raw.includes("Private name"));
 assert.ok(!store.raw.includes(pass));
 vault.lock();assert.equal(vault.unlocked,false);
 await assert.rejects(vault.save(value),/locked/);
 const reloaded=new Vault(store,validate);
 assert.deepEqual(await reloaded.unlock(pass),value);
});
test("wrong passphrase, malformed format and invalid payload fail closed",async()=>{
 const {store,vault}=await fixture();
 await assert.rejects(vault.unlock("incorrect passphrase"),/Cannot unlock/);
 assert.equal(vault.unlocked,false);
 const original=store.raw;
 for(const mutate of [e=>({...e,version:2}),e=>({...e,iterations:1}),e=>({...e,iv:"AAAA"}),e=>({...e,ciphertext:(e.ciphertext[0]==="A"?"B":"A")+e.ciphertext.slice(1)}),e=>({...e,salt:"AAAAAAAAAAAAAAAAAAAAAA=="})]){
  store.raw=JSON.stringify(mutate(JSON.parse(original)));
  await assert.rejects(vault.unlock(pass),/Cannot unlock/);
  assert.equal(vault.unlocked,false);
 }
 store.raw="{";
 await assert.rejects(vault.unlock(pass));
 store.raw=original;
 await assert.rejects(new Vault(store,()=>false).unlock(pass));
});
test("save rotates IV; persistence survives independent sessions",async()=>{
 const {store,vault}=await fixture();
 const first=JSON.parse(store.raw);
 await vault.save(value);
 const second=JSON.parse(store.raw);
 assert.notEqual(first.iv,second.iv);
 assert.notEqual(first.ciphertext,second.ciphertext);
 assert.equal(first.salt,second.salt);
 const changed={...value,expenses:[1000]};
 await vault.save(changed);
 assert.deepEqual(await new Vault(store,validate).unlock(pass),changed);
});
test("invalid saves leave previous ciphertext intact",async()=>{
 const {store,vault}=await fixture();const before=store.raw;
 await assert.rejects(vault.save({name:"x",expenses:[-1]}),/Invalid payload/);
 assert.equal(store.raw,before);
 await assert.rejects(vault.save({name:"x".repeat(8*1024*1024),expenses:[]}),/size limit/);
 assert.equal(store.raw,before);
});
test("stale concurrent writer cannot clobber committed data",async()=>{
 const {store,vault}=await fixture();const other=new Vault(store,validate);
 await other.unlock(pass);
 await vault.save({...value,name:"new"});
 await assert.rejects(other.save({...value,name:"stale"}),/Concurrent/);
 assert.equal(other.unlocked,false);
 assert.equal((await other.unlock(pass)).name,"new");
});
test("atomic encrypted backup and restore with explicit overwrite",async()=>{
 const {vault}=await fixture();vault.lock();const backup=await vault.backup();
 const dest=new MemoryStore();const target=new Vault(dest,validate);
 await target.restore(backup,pass);
 assert.equal(target.unlocked,false);
 assert.deepEqual(await target.unlock(pass),value);
 await target.save({...value,name:"modified"});
 const before=dest.raw;
 await assert.rejects(target.restore(backup,pass),/overwrite/);
 await assert.rejects(target.restore(backup,"wrong password value",true),/Cannot unlock/);
 assert.equal(dest.raw,before);
 await target.restore(backup,pass,true);
 assert.equal(target.unlocked,false);
 assert.deepEqual(await target.unlock(pass),value);
});
test("create refuses existing vault and weak passphrase",async()=>{
 const {vault}=await fixture();
 await assert.rejects(vault.create(pass,value),/already exists/);
 const store=new MemoryStore();await assert.rejects(new Vault(store,validate).create("short",value),/12 to 1024/);
 assert.equal(store.raw,null);
});
test("lock during unlock prevents session resurrection",async()=>{
 const {vault}=await fixture();vault.lock();
 const pending=vault.unlock(pass);
 vault.lock();
 await assert.rejects(pending,/locked during/);
 assert.equal(vault.unlocked,false);
});
test("overlapping operations are rejected",async()=>{
 const {vault}=await fixture();
 const pending=vault.save(value);
 await assert.rejects(vault.unlock(pass),/already in progress/);
 await pending;
});
test("independent vaults use different salts",async()=>{
 const a=await fixture();const b=await fixture();
 assert.notEqual(JSON.parse(a.store.raw).salt,JSON.parse(b.store.raw).salt);
});

test("group snapshot encryption uses independent salts, IVs and an authenticated domain",async()=>{
 const {encryptGroupSnapshot,decryptGroupSnapshot}=await import("../dist/index.js");
 const a=await encryptGroupSnapshot(pass,value,validate),b=await encryptGroupSnapshot(pass,value,validate);
 assert.notEqual(JSON.parse(a).salt,JSON.parse(b).salt);
 assert.notEqual(JSON.parse(a).iv,JSON.parse(b).iv);
 assert.ok(!a.includes(value.name));assert.ok(!a.includes(pass));
 assert.deepEqual(await decryptGroupSnapshot(a,pass,validate),value);
 await assert.rejects(decryptGroupSnapshot(a,"wrong passphrase value",validate));
 await assert.rejects(decryptGroupSnapshot(a,pass,()=>false));
 const envelope=JSON.parse(a);envelope.ciphertext=(envelope.ciphertext[0]==="A"?"B":"A")+envelope.ciphertext.slice(1);
 await assert.rejects(decryptGroupSnapshot(JSON.stringify(envelope),pass,validate));
 await assert.rejects(decryptGroupSnapshot(JSON.stringify({...JSON.parse(a),iterations:1}),pass,validate));
 const {store}=await fixture();
 await assert.rejects(decryptGroupSnapshot(store.raw,pass,validate));
 await assert.rejects(new Vault(new MemoryStore(),validate).restore(a,pass));
 await assert.rejects(encryptGroupSnapshot("short",value,validate),/12 to 1024/);
});
