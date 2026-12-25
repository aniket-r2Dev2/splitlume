import { balances, directRepayments, type Entry } from "../../ledger/src/index.js";
import { Vault, encryptGroupSnapshot, decryptGroupSnapshot, type RecordStore } from "../../vault/src/index.js";

export type Person = { id: string; name: string };
export type GroupPerson = Person & { departed?: true };
export type Group = { id: string; name: string; currency: string; people: GroupPerson[]; entries: Entry[]; archived?: true; directRepayments?: true; friend?: true; localMemberId?: string };
export type Snapshot = { profile: Person; groups: Group[] };
export type GroupSnapshot = {version:1;kind:"splitlume-group-snapshot";group:Group};
export type GroupImportPreview = {token:string;group:Group;eligibleIds:string[]};
const MAX_TRANSFER_PEOPLE=200,MAX_TRANSFER_ENTRIES=10_000;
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
function groupPerson(x:unknown):x is GroupPerson {
  return obj(x) && fields(x,["id","name",...(Object.hasOwn(x,"departed")?["departed"]:[])]) &&
    ident(x.id) && label(x.name) && (!Object.hasOwn(x,"departed") || x.departed===true);
}
export function activePeople(g:Group):GroupPerson[]{return g.people.filter(p=>!p.departed)}
/** Group-scoped local perspective; portable ledger IDs stay unchanged. */
export function memberForProfile(g:Group,profileId:string):string{return g.localMemberId??profileId}
export function entryReferences(e:Entry,id:string):boolean {
  return e.kind==="expense"?e.payers.some(a=>a.personId===id)||e.shares.some(a=>a.personId===id):e.from===id||e.to===id;
}
export function entryHasDeparted(g:Group,e:Entry):boolean {
  return g.people.some(p=>p.departed&&entryReferences(e,p.id));
}
/** In either repayment mode, departure requires clearing all bilateral obligations. */
export function departureBlockers(g:Group):Set<string>{
  const ids=g.people.map(p=>p.id);
  const blocked=new Set([...balances(ids,g.entries)].filter(([,n])=>n!==0).map(([id])=>id));
  for(const t of directRepayments(ids,g.entries)){blocked.add(t.from);blocked.add(t.to)}
  return blocked;
}
export function canRemoveMember(g:Group,ownerId:string,id:string):boolean{
  return !g.archived&&!g.friend&&id!==ownerId&&activePeople(g).length>1&&
    g.people.some(p=>p.id===id&&!p.departed)&&!g.entries.some(e=>entryReferences(e,id));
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
  if (!obj(x) || !fields(x,["id","name","currency","people","entries",...(Object.hasOwn(x,"archived")?["archived"]:[]),...(Object.hasOwn(x,"directRepayments")?["directRepayments"]:[]),...(Object.hasOwn(x,"friend")?["friend"]:[]),...(Object.hasOwn(x,"localMemberId")?["localMemberId"]:[])]) || (Object.hasOwn(x,"friend") && x.friend!==true) || (Object.hasOwn(x,"archived") && x.archived!==true) || (Object.hasOwn(x,"directRepayments") && x.directRepayments!==true) || !ident(x.id) || !label(x.name) || typeof x.currency !== "string" || !/^[A-Z]{3}$/.test(x.currency) || !Array.isArray(x.people) || !x.people.length || !x.people.every(groupPerson) || !Array.isArray(x.entries) || !x.entries.every(entry)) return false;
  try {
    balances(x.people.map(p=>p.id),x.entries);
    if(Object.hasOwn(x,"localMemberId") && (!ident(x.localMemberId)||x.friend||!x.people.some(p=>p.id===x.localMemberId&&!p.departed)))return false;
    const former=x.people.filter(p=>p.departed);
    if(former.length){
      if(x.friend || former.length===x.people.length)return false;
      const blocked=departureBlockers(x as Group);
      if(former.some(p=>blocked.has(p.id)))return false;
    }
    return true;
  } catch { return false; }
}
function snapshot(x: unknown): x is Snapshot {
  if (!obj(x) || !fields(x,["profile","groups"]) || !person(x.profile) || !Array.isArray(x.groups) || !x.groups.every(group)) return false;
  if (new Set(x.groups.map(g=>g.id)).size !== x.groups.length) return false;
  const profile=x.profile;
  const friends=new Set<string>(),names=new Set<string>();
  for(const g of x.groups){
    if(g.people.some(p=>p.id===profile.id&&p.departed))return false;
    if(g.localMemberId&&(g.localMemberId===profile.id||g.people.some(p=>p.id===profile.id)))return false;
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
export function validateGroupSnapshot(x:unknown):x is GroupSnapshot{
  return obj(x)&&fields(x,["version","kind","group"])&&x.version===1&&x.kind==="splitlume-group-snapshot"&&
    obj(x.group)&&!Object.hasOwn(x.group,"friend")&&!Object.hasOwn(x.group,"localMemberId")&&
    Array.isArray(x.group.people)&&x.group.people.length<=MAX_TRANSFER_PEOPLE&&
    Array.isArray(x.group.entries)&&x.group.entries.length<=MAX_TRANSFER_ENTRIES&&group(x.group);
}
function portableGroup(g:Group):GroupSnapshot{
  const copy=structuredClone(g);delete copy.localMemberId;
  const data:GroupSnapshot={version:1,kind:"splitlume-group-snapshot",group:copy};
  if(!validateGroupSnapshot(data))throw new Error("Group is not portable or exceeds transfer limits");
  return data;
}
function eligibleMembers(g:Group,profileId:string):string[]{
  // If the current profile ID is already represented, no other mapping is allowed.
  return g.people.some(p=>p.id===profileId)?activePeople(g).filter(p=>p.id===profileId).map(p=>p.id):activePeople(g).map(p=>p.id);
}
export function isGroupSettled(group:Group):boolean {
  const ids=group.people.map(p=>p.id);
  return group.directRepayments?directRepayments(ids,group.entries).length===0:[...balances(ids,group.entries).values()].every(amount=>amount===0);
}
// Historical entries involving a departed member are immutable until a separate
// explicit reactivation. Snapshot restore and undo intentionally restore past states.
type MembershipChange={groupId:string;personId:string;departed:boolean};
function protectDepartureHistory(previous:Snapshot,next:Snapshot,membership?:MembershipChange,deleting?:string):void{
  for(const before of previous.groups){
    const after=next.groups.find(g=>g.id===before.id);
    if(!after){
      if(before.people.some(p=>p.departed)&&before.id!==deleting)throw new Error("Use settled ledger deletion to remove departed member history");
      continue;
    }
    if(before.localMemberId!==after.localMemberId)throw new Error("Local group membership mapping cannot change");
    const former=new Set([...before.people,...after.people].filter(p=>p.departed).map(p=>p.id));
    if(!former.size)continue;
    for(const id of former){
      const old=before.people.find(p=>p.id===id),current=after.people.find(p=>p.id===id);
      if(!old||!current||old.name!==current.name)throw new Error("Departed member identity must be retained");
      if(!!old.departed!==!!current.departed && (membership?.groupId!==before.id || membership.personId!==id || membership.departed!==!!current.departed))throw new Error("Use explicit member departure or reactivation");
    }
    const ids=[...former];
    const history=(g:Group)=>JSON.stringify(g.entries.filter(e=>ids.some(id=>entryReferences(e,id))));
    if(history(before)!==history(after))throw new Error("Entries involving departed members are read-only");
  }
}
export class LocalRepository {
  #vault: Vault<LocalData>;
  #data: LocalData | null = null;
  #busy = false;
  #epoch = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #preview:GroupImportPreview|null=null;
  #previewRevision=0;
  constructor(store: RecordStore, private readonly idleMs = 5*60*1000) {
    if (!Number.isSafeInteger(idleMs) || idleMs<1 || idleMs>2_147_483_647) throw new Error("Invalid idle timeout");
    this.#vault = new Vault(store,validateLocalData);
  }
  get unlocked(): boolean { return this.#vault.unlocked && this.#data!==null; }
  lock(): void {
    this.cancelGroupImport();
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
    this.cancelGroupImport();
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
      this.cancelGroupImport();
      this.#data=null;
      clearTimeout(this.#timer);
      this.#accept(await this.#vault.unlock(passphrase),epoch);
    });
  }
  async change(edit:(draft:Snapshot)=>void): Promise<void> {
    await this.#change(edit);
  }
  async #change(edit:(draft:Snapshot)=>void,membership?:MembershipChange,deleting?:string): Promise<void> {
    await this.#run(async epoch=>{
      if (!this.unlocked || !this.#data) throw new Error("Repository locked");
      const previous=this.#data;
      const draft=structuredClone(previous.current);
      edit(draft);
      if (draft.profile.id!==previous.current.profile.id) throw new Error("Profile identity cannot change");
      // Detach from caller references before asynchronous persistence.
      const data:LocalData=structuredClone({version:1,current:draft,undo:[...previous.undo,previous.current].slice(-LIMIT)});
      if (!validateLocalData(data)) throw new Error("Invalid local data");
      protectDepartureHistory(previous.current,data.current,membership,deleting);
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
      if(group.id!==id)throw new Error("Group identity cannot change");
      if(group.friend!==friend || (friend && (group.people.length!==2 || group.people.some((p,i)=>p.id!==ids[i]))))throw new Error("Friend ledger identity cannot change");
    });
  }
  async removeUnusedMember(id:string,personId:string):Promise<void>{
    await this.change(d=>{
      const g=d.groups.find(g=>g.id===id);
      if(!g||!canRemoveMember(g,memberForProfile(g,d.profile.id),personId))throw new Error("Participant cannot be removed");
      g.people=g.people.filter(p=>p.id!==personId);
    });
  }
  async setMemberDeparted(id:string,personId:string,departed:boolean):Promise<void>{
    await this.#change(d=>{
      const g=d.groups.find(g=>g.id===id);
      if(!g||g.archived||g.friend||personId===memberForProfile(g,d.profile.id)||typeof departed!=="boolean")throw new Error("Invalid member departure");
      const p=g.people.find(p=>p.id===personId);
      if(!p||!!p.departed===departed)throw new Error("Invalid member departure");
      if(departed){
        if(activePeople(g).length<2||departureBlockers(g).has(personId))throw new Error("Clear all member obligations before departure");
        p.departed=true;
      }else delete p.departed;
    },{groupId:id,personId,departed});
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
    await this.#change(d=>{
      const group=d.groups.find(g=>g.id===id);
      if(!group)throw new Error("Group missing");
      if(group.archived)throw new Error("Restore archived group before deleting");
      if(!isGroupSettled(group))throw new Error("Settle all participant balances before deleting");
      d.groups=d.groups.filter(g=>g.id!==id);
    },undefined,id);
  }
  async renameProfile(name:string): Promise<void> {
    await this.change(d=>{
      d.profile.name=name;
      for(const g of d.groups)for(const person of g.people)if(person.id===d.profile.id)person.name=name;
    });
  }
  async exportGroup(id:string,passphrase:string):Promise<string>{
    return this.#run(async epoch=>{
      if(!this.unlocked||!this.#data)throw new Error("Repository locked");
      this.touch();
      const g=this.#data.current.groups.find(g=>g.id===id);
      if(!g)throw new Error("Group missing");
      const raw=await encryptGroupSnapshot(passphrase,portableGroup(g),validateGroupSnapshot);
      if(epoch!==this.#epoch||!this.unlocked)throw new Error("Repository locked during export");
      return raw;
    });
  }
  cancelGroupImport():void{this.#preview=null;this.#previewRevision++}
  async previewGroupImport(raw:string,passphrase:string):Promise<GroupImportPreview>{
    return this.#run(async epoch=>{
      this.cancelGroupImport();
      const revision=this.#previewRevision;
      if(!this.unlocked||!this.#data)throw new Error("Repository locked");
      this.touch();
      const {group:g}=await decryptGroupSnapshot(raw,passphrase,validateGroupSnapshot);
      if(epoch!==this.#epoch||revision!==this.#previewRevision||!this.unlocked||!this.#data)throw new Error("Import preview cancelled or vault locked");
      if(this.#data.current.groups.some(x=>x.id===g.id))throw new Error("Group already exists");
      const eligibleIds=eligibleMembers(g,this.#data.current.profile.id);
      if(!eligibleIds.length)throw new Error("No active participant can be mapped to this profile");
      this.#preview={token:crypto.randomUUID(),group:g,eligibleIds};
      return structuredClone(this.#preview);
    });
  }
  async importGroup(token:string,personId:string):Promise<string>{
    let importedId="";
    await this.#change(d=>{
      const preview=this.#preview;
      if(!preview||preview.token!==token)throw new Error("Import preview expired; open the file again");
      this.cancelGroupImport();
      if(!eligibleMembers(preview.group,d.profile.id).includes(personId))throw new Error("Select an eligible active participant");
      if(d.groups.some(g=>g.id===preview.group.id))throw new Error("Group already exists");
      const g=structuredClone(preview.group);
      if(personId!==d.profile.id)g.localMemberId=personId;
      d.groups.push(g);importedId=g.id;
    });
    return importedId;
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
