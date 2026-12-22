import { balances, directRepayments, type Entry } from "../../ledger/src/index.js";
import { Vault, type RecordStore } from "../../vault/src/index.js";

export type Person = { id: string; name: string };
export type Group = { id: string; name: string; currency: string; people: Person[]; entries: Entry[]; archived?: true; directRepayments?: true; friend?: true };
export type Snapshot = { profile: Person; groups: Group[] };
export type LocalData = { version: 1; current: Snapshot; undo: Snapshot[] };
const LIMIT = 20;
const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const fields = (x: Record<string, unknown>, keys: string[]) => Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
const label = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 120 && x.trim() === x;
const ident = (x: unknown): x is string => label(x);
const friendNameKey=(name:string)=>name.normalize("NFC").toLowerCase();
function person(x: unknown): x is Person {
  return obj(x) && fields(x,["id","name"]) && ident(x.id) && label(x.name);
}
function allocation(x: unknown): boolean {
  return obj(x) && fields(x,["personId","amount"]) && ident(x.personId) && Number.isSafeInteger(x.amount) && (x.amount as number)>=0;
}
function validDate(x:unknown): boolean {
  if(typeof x!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(x))return false;
  const d=new Date(x+"T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===x;
}
function entry(x: unknown): x is Entry {
  if (!obj(x) || !ident(x.id) || !Number.isSafeInteger(x.amount) || (x.amount as number)<=0) return false;
  if (x.kind === "expense") return fields(x,["id","kind","amount","payers","shares",...(["description","date"].filter(k=>Object.hasOwn(x,k)))]) && (!Object.hasOwn(x,"description") || label(x.description)) && (!Object.hasOwn(x,"date") || validDate(x.date)) && Array.isArray(x.payers) && Array.isArray(x.shares) && x.payers.every(allocation) && x.shares.every(allocation);
  return x.kind === "settlement" && fields(x,["id","kind","amount","from","to"]) && ident(x.from) && ident(x.to);
}
function group(x: unknown): x is Group {
  if (!obj(x) || !fields(x,["id","name","currency","people","entries",...(Object.hasOwn(x,"archived")?["archived"]:[]),...(Object.hasOwn(x,"directRepayments")?["directRepayments"]:[]),...(Object.hasOwn(x,"friend")?["friend"]:[])]) || (Object.hasOwn(x,"friend") && x.friend!==true) || (Object.hasOwn(x,"archived") && x.archived!==true) || (Object.hasOwn(x,"directRepayments") && x.directRepayments!==true) || !ident(x.id) || !label(x.name) || typeof x.currency !== "string" || !/^[A-Z]{3}$/.test(x.currency) || !Array.isArray(x.people) || !x.people.length || !x.people.every(person) || !Array.isArray(x.entries) || !x.entries.every(entry)) return false;
  try { balances(x.people.map(p=>p.id),x.entries); return true; } catch { return false; }
}
function snapshot(x: unknown): x is Snapshot {
  if (!obj(x) || !fields(x,["profile","groups"]) || !person(x.profile) || !Array.isArray(x.groups) || !x.groups.every(group)) return false;
  if (new Set(x.groups.map(g=>g.id)).size !== x.groups.length) return false;
  const profile=x.profile;
  const friends=new Set<string>(),names=new Set<string>();
  for(const g of x.groups){
    if(!g.friend)continue;
    const [owner,friend]=g.people;
    if(g.currency!=="INR" || g.directRepayments || g.people.length!==2 ||
       owner?.id!==profile.id || owner.name!==profile.name || !friend ||
       friend.id===profile.id || friend.name!==g.name || friends.has(friend.id) || names.has(friendNameKey(friend.name)))return false;
    friends.add(friend.id);names.add(friendNameKey(friend.name));
  }
  return true;
}
export function validateLocalData(x: unknown): x is LocalData {
  return obj(x) && fields(x,["version","current","undo"]) && x.version===1 && snapshot(x.current) && Array.isArray(x.undo) && x.undo.length<=LIMIT && x.undo.every(snapshot) && x.undo.every(s=>s.profile.id===(x.current as Snapshot).profile.id);
}
export function isGroupSettled(group:Group):boolean {
  const ids=group.people.map(p=>p.id);
  return group.directRepayments?directRepayments(ids,group.entries).length===0:[...balances(ids,group.entries).values()].every(amount=>amount===0);
}
export class LocalRepository {
  #vault: Vault<LocalData>;
  #data: LocalData | null = null;
  #busy = false;
  #epoch = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  constructor(store: RecordStore, private readonly idleMs = 5*60*1000) {
    if (!Number.isSafeInteger(idleMs) || idleMs<1 || idleMs>2_147_483_647) throw new Error("Invalid idle timeout");
    this.#vault = new Vault(store,validateLocalData);
  }
  get unlocked(): boolean { return this.#vault.unlocked && this.#data!==null; }
  lock(): void {
    this.#epoch++;
    this.#data=null;
    this.#vault.lock();
    clearTimeout(this.#timer);
  }
  touch(): void {
    if (!this.unlocked) return;
    clearTimeout(this.#timer);
    this.#timer=setTimeout(()=>this.lock(),this.idleMs);
  }
  current(): Snapshot {
    if (!this.unlocked || !this.#data) throw new Error("Repository locked");
    this.touch();
    return structuredClone(this.#data.current);
  }
  async #run<T>(action:(epoch:number)=>Promise<T>): Promise<T> {
    if (this.#busy) throw new Error("Repository busy");
    this.#busy=true;
    try { return await action(this.#epoch); }
    finally { this.#busy=false; if (!this.#vault.unlocked) this.lock(); }
  }
  #accept(data:LocalData,epoch:number): void {
    if (epoch!==this.#epoch || !this.#vault.unlocked) throw new Error("Repository locked during operation");
    this.#data=data;
    this.touch();
  }
  async create(passphrase:string,name:string): Promise<void> {
    await this.#run(async epoch=>{
      const data:LocalData={version:1,current:{profile:{id:crypto.randomUUID(),name},groups:[]},undo:[]};
      await this.#vault.create(passphrase,data);
      this.#accept(data,epoch);
    });
  }
  async unlock(passphrase:string): Promise<void> {
    await this.#run(async epoch=>{
      this.#data=null;
      clearTimeout(this.#timer);
      this.#accept(await this.#vault.unlock(passphrase),epoch);
    });
  }
  async change(edit:(draft:Snapshot)=>void): Promise<void> {
    await this.#run(async epoch=>{
      if (!this.unlocked || !this.#data) throw new Error("Repository locked");
      const previous=this.#data;
      const draft=structuredClone(previous.current);
      edit(draft);
      if (draft.profile.id!==previous.current.profile.id) throw new Error("Profile identity cannot change");
      // Detach from caller references before asynchronous persistence.
      const data:LocalData=structuredClone({version:1,current:draft,undo:[...previous.undo,previous.current].slice(-LIMIT)});
      if (!validateLocalData(data)) throw new Error("Invalid local data");
      await this.#vault.save(data);
      this.#accept(data,epoch);
    });
  }
  async undo(): Promise<void> {
    await this.#run(async epoch=>{
      if (!this.unlocked || !this.#data) throw new Error("Repository locked");
      const last=this.#data.undo.at(-1);
      if (!last) throw new Error("Nothing to undo");
      const data:LocalData={version:1,current:last,undo:this.#data.undo.slice(0,-1)};
      await this.#vault.save(data);
      this.#accept(data,epoch);
    });
  }
  async changeGroup(id:string,edit:(group:Group)=>void): Promise<void> {
    await this.change(d=>{
      const group=d.groups.find(g=>g.id===id);
      if(!group)throw new Error("Group missing");
      if(group.archived)throw new Error("Restore archived group before editing");
      const friend=group.friend, ids=group.people.map(p=>p.id);
      edit(group);
      if(group.friend!==friend || (friend && (group.people.length!==2 || group.people.some((p,i)=>p.id!==ids[i]))))throw new Error("Friend ledger identity cannot change");
    });
  }
  /** A friend is a private two-person INR ledger, not an authenticated remote account. */
  async createFriend(name:string):Promise<void>{
    await this.change(d=>{
      if(!label(name))throw new Error("Invalid friend name");
      if(d.groups.some(g=>g.friend&&friendNameKey(g.name)===friendNameKey(name)))throw new Error("Friend name already exists");
      d.groups.push({id:crypto.randomUUID(),name,currency:"INR",people:[{...d.profile},{id:crypto.randomUUID(),name}],entries:[],friend:true});
    });
  }
  async renameGroup(id:string,name:string): Promise<void> {
    await this.changeGroup(id,group=>{
      if(!label(name))throw new Error("Invalid group name");
      group.name=name;
      if(group.friend)group.people[1]!.name=name;
    });
  }
  async setDirectRepayments(id:string,direct:boolean):Promise<void>{
    await this.changeGroup(id,group=>{
      if(group.friend)throw new Error("Friend ledgers use two-person net balances");
      if(typeof direct!=="boolean"||!!group.directRepayments===direct)throw new Error("Invalid repayment mode transition");
      if(direct)group.directRepayments=true;else delete group.directRepayments;
    });
  }
  async setGroupArchived(id:string,archived:boolean): Promise<void> {
    await this.change(d=>{
      const group=d.groups.find(g=>g.id===id);
      if(!group)throw new Error("Group missing");
      if(typeof archived!=="boolean"||!!group.archived===archived)throw new Error("Invalid archive transition");
      if(archived)group.archived=true;else delete group.archived;
    });
  }
  async deleteGroup(id:string): Promise<void> {
    await this.change(d=>{
      const group=d.groups.find(g=>g.id===id);
      if(!group)throw new Error("Group missing");
      if(group.archived)throw new Error("Restore archived group before deleting");
      if(!isGroupSettled(group))throw new Error("Settle all participant balances before deleting");
      d.groups=d.groups.filter(g=>g.id!==id);
    });
  }
  async renameProfile(name:string): Promise<void> {
    await this.change(d=>{
      d.profile.name=name;
      for(const g of d.groups)for(const person of g.people)if(person.id===d.profile.id)person.name=name;
    });
  }
  async erase(passphrase:string): Promise<void> {
    await this.#run(async ()=>{
      await this.#vault.erase(passphrase);
      this.lock();
    });
  }
  backup(): Promise<string> { return this.#vault.backup(); }
  async restore(raw:string,passphrase:string,overwrite=false): Promise<void> {
    await this.#run(async ()=>{
      await this.#vault.restore(raw,passphrase,overwrite);
      this.lock();
    });
  }
}
