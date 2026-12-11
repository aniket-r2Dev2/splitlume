/** All amounts are nonnegative integer minor units in a single currency. */
export type Allocation = Readonly<{ personId: string; amount: number }>;
export type Expense = Readonly<{ kind: "expense"; id: string; description?: string; date?: string; amount: number; payers: readonly Allocation[]; shares: readonly Allocation[] }>;
export type Settlement = Readonly<{ kind: "settlement"; id: string; from: string; to: string; amount: number }>;
export type Entry = Expense | Settlement;
export type Transfer = Omit<Settlement, "kind" | "id">;

function id(value: string): void {
  if (typeof value !== "string" || !value.trim() || value !== value.trim()) throw new Error("Invalid ID");
}
function money(value: number, positive = false): void {
  if (!Number.isSafeInteger(value) || value < (positive ? 1 : 0)) throw new Error("Invalid minor-unit amount");
}
function add(a: number, b: number): number {
  const result = a + b;
  if (!Number.isSafeInteger(result)) throw new Error("Balance overflow");
  return result;
}
function unique(ids: readonly string[]): void {
  const seen = new Set<string>();
  for (const value of ids) {
    id(value);
    if (seen.has(value)) throw new Error("Duplicate ID");
    seen.add(value);
  }
}
function compare(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }

/** Remainder cents go to the lexicographically first IDs, independent of input order. */
export function equalSplit(amount: number, personIds: readonly string[]): Allocation[] {
  money(amount, true);
  if (!personIds.length) throw new Error("No participants");
  unique(personIds);
  const sorted = [...personIds].sort(compare);
  const base = Math.floor(amount / sorted.length);
  const remainder = amount % sorted.length;
  return sorted.map((personId, i) => ({ personId, amount: base + (i < remainder ? 1 : 0) }));
}

export type Weight = Readonly<{personId:string;weight:number}>;
/** Largest remainder allocation. Exact integer arithmetic; ties use lexical participant IDs. */
export function weightedSplit(amount:number,weights:readonly Weight[]):Allocation[]{
  money(amount,true);
  if(!weights.length)throw new Error("No participants");
  unique(weights.map(w=>w.personId));
  let total=0n;
  for(const w of weights){money(w.weight,true);total+=BigInt(w.weight)}
  const rows=weights.map(w=>{
    const product=BigInt(amount)*BigInt(w.weight);
    return {personId:w.personId,amount:Number(product/total),remainder:product%total};
  });
  let left=amount-rows.reduce((sum,row)=>sum+row.amount,0);
  rows.sort((a,b)=>a.remainder===b.remainder?compare(a.personId,b.personId):a.remainder>b.remainder?-1:1);
  for(const row of rows){if(left===0)break;row.amount++;left--}
  return rows.sort((a,b)=>compare(a.personId,b.personId)).map(({personId,amount})=>({personId,amount}));
}
/** Percentages are integer basis points: 100.00 percent = 10,000. */
export function percentageSplit(amount:number,weights:readonly Weight[]):Allocation[]{
  for(const w of weights)money(w.weight,true);
  if(weights.reduce((sum,w)=>sum+BigInt(w.weight),0n)!==10000n)throw new Error("Percentages must total 100%");
  return weightedSplit(amount,weights);
}

/** Assign nonnegative extras first, then divide the remaining amount equally. */
export function adjustmentSplit(amount:number,extras:readonly Allocation[]):Allocation[]{
  money(amount,true);
  if(!extras.length)throw new Error("No participants");
  unique(extras.map(a=>a.personId));
  let total=0n;
  for(const a of extras){money(a.amount);total+=BigInt(a.amount)}
  if(total>BigInt(amount))throw new Error("Adjustments exceed expense total");
  const remaining=BigInt(amount)-total;
  const sorted=[...extras].sort((a,b)=>compare(a.personId,b.personId));
  const count=BigInt(sorted.length),base=remaining/count,remainder=remaining%count;
  return sorted.map((a,i)=>({personId:a.personId,amount:Number(BigInt(a.amount)+base+(BigInt(i)<remainder?1n:0n))}));
}

function checkAllocations(allocations: readonly Allocation[], total: number, people: ReadonlySet<string>): void {
  if (!allocations.length) throw new Error("Empty allocation");
  unique(allocations.map(a => a.personId));
  let sum = 0;
  for (const a of allocations) {
    if (!people.has(a.personId)) throw new Error("Unknown participant");
    money(a.amount);
    sum = add(sum, a.amount);
  }
  if (sum !== total) throw new Error("Allocations do not reconcile");
}

/** Positive balance = owed money. Negative balance = owes money. */
export function balances(personIds: readonly string[], entries: readonly Entry[]): Map<string, number> {
  unique(personIds);
  unique(entries.map(e => e.id));
  const result = new Map(personIds.map(personId => [personId, 0]));
  const people = new Set(personIds);
  const adjust = (personId: string, delta: number) => {
    const previous = result.get(personId);
    if (previous === undefined) throw new Error("Unknown participant");
    result.set(personId, add(previous, delta));
  };
  for (const entry of entries) {
    money(entry.amount, true);
    if (entry.kind === "expense") {
      checkAllocations(entry.payers, entry.amount, people);
      checkAllocations(entry.shares, entry.amount, people);
      // Net each participant's contribution before applying it, avoiding transient overflow.
      const net = new Map<string, number>();
      for (const p of entry.payers) net.set(p.personId, p.amount);
      for (const s of entry.shares) net.set(s.personId, add(net.get(s.personId) ?? 0, -s.amount));
      for (const [personId, delta] of net) adjust(personId, delta);
    } else if (entry.kind === "settlement") {
      if (entry.from === entry.to) throw new Error("Self settlement");
      adjust(entry.from, entry.amount);
      adjust(entry.to, -entry.amount);
    } else {
      throw new Error("Unknown entry kind");
    }
  }
  return result;
}

/** Deterministic greedy settlement plan; not guaranteed globally minimal transaction count. */
export function simplify(input: ReadonlyMap<string, number>): Transfer[] {
  let total = 0n;
  const debtors: { id: string; amount: number }[] = [];
  const creditors: { id: string; amount: number }[] = [];
  for (const [personId, amount] of input) {
    id(personId);
    if (!Number.isSafeInteger(amount)) throw new Error("Invalid balance");
    total += BigInt(amount);
    if (amount < 0) debtors.push({ id: personId, amount: -amount });
    if (amount > 0) creditors.push({ id: personId, amount });
  }
  if (total !== 0n) throw new Error("Unbalanced ledger");
  const order = (a: {id: string; amount: number}, b: {id: string; amount: number}) =>
    b.amount === a.amount ? compare(a.id, b.id) : b.amount > a.amount ? 1 : -1;
  debtors.sort(order);
  creditors.sort(order);
  const transfers: Transfer[] = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i]!;
    const c = creditors[j]!;
    const amount = Math.min(d.amount, c.amount);
    transfers.push({ from: d.id, to: c.id, amount });
    d.amount -= amount;
    c.amount -= amount;
    if (!d.amount) i++;
    if (!c.amount) j++;
  }
  return transfers;
}

/**
 * Net bilateral obligations without rerouting between participants across entries.
 * Each expense matches its own net payers and debtors deterministically.
 * Recorded settlements reduce the corresponding pair (overpayment reverses it).
 * BigInt preserves gross pair totals even when safe net balances hide large cycles.
 */
export function directRepayments(personIds:readonly string[],entries:readonly Entry[]):Transfer[]{
  balances(personIds,entries);
  const pairs=new Map<string,Map<string,bigint>>();
  const record=(from:string,to:string,amount:number)=>{
    const [a,b]=compare(from,to)<0?[from,to]:[to,from];
    let row=pairs.get(a);
    if(!row){row=new Map();pairs.set(a,row)}
    row.set(b,(row.get(b)??0n)+(from===a?1n:-1n)*BigInt(amount));
  };
  for(const entry of entries){
    if(entry.kind==="settlement"){record(entry.to,entry.from,entry.amount);continue}
    const net=new Map<string,number>();
    for(const p of entry.payers)net.set(p.personId,p.amount);
    for(const p of entry.shares)net.set(p.personId,(net.get(p.personId)??0)-p.amount);
    for(const t of simplify(net))record(t.from,t.to,t.amount);
  }
  const transfers:Transfer[]=[];
  const max=BigInt(Number.MAX_SAFE_INTEGER);
  for(const [a,row] of [...pairs].sort(([a],[b])=>compare(a,b))){
    for(const [b,value] of [...row].sort(([a],[b])=>compare(a,b))){
      let remaining=value<0n?-value:value;
      const [from,to]=value<0n?[b,a]:[a,b];
      while(remaining>0n){
        const amount=remaining>max?max:remaining;
        transfers.push({from,to,amount:Number(amount)});remaining-=amount;
      }
    }
  }
  return transfers;
}

/** Pure snapshot replacement. Persistence and undo history are the storage layer's responsibility. */
export function replaceEntry(entries: readonly Entry[], replacement: Entry): Entry[] {
  unique(entries.map(e => e.id));
  id(replacement.id);
  if (!entries.some(e => e.id === replacement.id)) throw new Error("Entry not found");
  return entries.map(e => e.id === replacement.id ? replacement : e);
}
export function removeEntry(entries: readonly Entry[], entryId: string): Entry[] {
  unique(entries.map(e => e.id));
  id(entryId);
  if (!entries.some(e => e.id === entryId)) throw new Error("Entry not found");
  return entries.filter(e => e.id !== entryId);
}
