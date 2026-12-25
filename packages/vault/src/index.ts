/**
 * Local encrypted JSON vault. No network, telemetry, or runtime dependencies.
 * Storage adapters implement atomic compare-and-swap over an opaque encrypted record.
 */
export interface RecordStore {
  read(): Promise<string | null>;
  compareAndSwap(expected: string | null, next: string | null): Promise<boolean>;
}
export type Validator<T> = (value: unknown) => value is T;
type Envelope = { version: 1; iterations: number; salt: string; iv: string; ciphertext: string };
const ITERATIONS = 600_000;
const MAX_BYTES = 8 * 1024 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
const aad = encoder.encode("splitlume:vault:1:pbkdf2-sha256:aes-gcm");
const groupAad = encoder.encode("splitlume:group-snapshot:1:pbkdf2-sha256:aes-gcm");
function encode(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) out += String.fromCharCode(byte);
  return btoa(out);
}
function decode(value: string, max: number): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string" || value.length > Math.ceil(max / 3) * 4) throw new Error("Invalid encoding");
  const raw = atob(value);
  if (raw.length > max) throw new Error("Invalid length");
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
  if (encode(bytes) !== value) throw new Error("Noncanonical encoding");
  return bytes;
}
function parse(raw: string): Envelope {
  if (typeof raw !== "string" || raw.length > Math.ceil((MAX_BYTES + 16) / 3) * 4 + 512) throw new Error("Invalid vault size");
  const e = JSON.parse(raw) as Envelope;
  if (!e || Object.keys(e).sort().join(",") !== "ciphertext,iterations,iv,salt,version" ||
    e.version !== 1 || e.iterations !== ITERATIONS ||
    decode(e.salt,16).length !== 16 || decode(e.iv,12).length !== 12 ||
    decode(e.ciphertext,MAX_BYTES+16).length < 16) throw new Error("Unsupported vault format");
  return e;
}
async function derive(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  if (typeof passphrase !== "string" || passphrase.length < 12 || passphrase.length > 1024) throw new Error("Use a passphrase of 12 to 1024 characters");
  const material = await crypto.subtle.importKey("raw",encoder.encode(passphrase),"PBKDF2",false,["deriveKey"]);
  return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:ITERATIONS},material,
    {name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function open<T>(raw: string, passphrase: string, validate: Validator<T>,context=aad): Promise<{key:CryptoKey; salt:string; value:T}> {
  try {
    const e = parse(raw);
    const key = await derive(passphrase,decode(e.salt,16));
    const bytes = await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(e.iv,12),additionalData:context},key,decode(e.ciphertext,MAX_BYTES+16));
    const value: unknown = JSON.parse(decoder.decode(bytes));
    if (!validate(value)) throw new Error("Invalid payload");
    return {key,salt:e.salt,value};
  } catch {
    throw new Error("Cannot unlock vault: incorrect passphrase, damaged data or unsupported format");
  }
}
async function seal<T>(key: CryptoKey, salt:string, value:T, validate:Validator<T>,context=aad): Promise<string> {
  // Validate the actual JSON round trip, not merely a caller-owned reference.
  const json = JSON.stringify(value);
  if (typeof json !== "string" || !validate(JSON.parse(json))) throw new Error("Invalid payload");
  const bytes = encoder.encode(json);
  if (bytes.length > MAX_BYTES) throw new Error("Vault exceeds size limit");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:context},key,bytes);
  return JSON.stringify({version:1,iterations:ITERATIONS,salt,iv:encode(iv),ciphertext:encode(new Uint8Array(ciphertext))} satisfies Envelope);
}
/** Independent passphrase, fresh salt and IV, and a fixed domain distinct from vault backups. */
export async function encryptGroupSnapshot<T>(passphrase:string,value:T,validate:Validator<T>):Promise<string>{
  const salt=crypto.getRandomValues(new Uint8Array(16));
  return seal(await derive(passphrase,salt),encode(salt),value,validate,groupAad);
}
export async function decryptGroupSnapshot<T>(raw:string,passphrase:string,validate:Validator<T>):Promise<T>{
  return (await open(raw,passphrase,validate,groupAad)).value;
}
type Session = {key:CryptoKey; salt:string; raw:string; generation:number};
export class Vault<T> {
  #session: Session | null = null;
  #generation = 0;
  #busy = false;
  constructor(private readonly store: RecordStore, private readonly validate: Validator<T>) {}
  get unlocked(): boolean { return this.#session !== null; }
  lock(): void { this.#generation++; this.#session = null; }
  #start(): number {
    if (this.#busy) throw new Error("Vault operation already in progress");
    this.#busy = true;
    return this.#generation;
  }
  #check(generation:number): void {
    if (generation !== this.#generation) throw new Error("Vault locked during operation");
  }
  async create(passphrase:string,value:T): Promise<void> {
    const generation = this.#start();
    try {
      if (await this.store.read() !== null) throw new Error("Vault already exists");
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const key = await derive(passphrase,salt);
      const raw = await seal(key,encode(salt),value,this.validate);
      this.#check(generation);
      if (!await this.store.compareAndSwap(null,raw)) throw new Error("Concurrent vault change");
      this.#check(generation);
      this.#session = {key,salt:encode(salt),raw,generation};
    } finally { this.#busy = false; }
  }
  async unlock(passphrase:string): Promise<T> {
    const generation = this.#start();
    this.#session = null;
    try {
      const raw = await this.store.read();
      if (raw === null) throw new Error("Vault does not exist");
      const opened = await open(raw,passphrase,this.validate);
      this.#check(generation);
      this.#session = {key:opened.key,salt:opened.salt,raw,generation};
      return opened.value;
    } finally { this.#busy = false; }
  }
  async save(value:T): Promise<void> {
    const generation = this.#start();
    try {
      const session = this.#session;
      if (!session) throw new Error("Vault locked");
      const raw = await seal(session.key,session.salt,value,this.validate);
      this.#check(generation);
      if (!await this.store.compareAndSwap(session.raw,raw)) {
        this.lock();
        throw new Error("Concurrent vault change; unlock again");
      }
      this.#check(generation);
      this.#session = {...session,raw};
    } finally { this.#busy = false; }
  }
  /** Delete only the exact record authenticated by the current session. */
  async erase(passphrase:string): Promise<void> {
    const generation=this.#start();
    try {
      const session=this.#session;
      if(!session)throw new Error("Vault locked");
      await open(session.raw,passphrase,this.validate);
      this.#check(generation);
      if(!await this.store.compareAndSwap(session.raw,null)){
        this.lock();
        throw new Error("Concurrent vault change; unlock again");
      }
      this.lock();
    }finally{this.#busy=false}
  }
  /** Encrypted backup only, even while locked. */
  async backup(): Promise<string> {
    const raw = await this.store.read();
    if (raw === null) throw new Error("Vault does not exist");
    parse(raw);
    return raw;
  }
  /** Explicit overwrite consent; authenticate and validate backup before atomic replacement. */
  async restore(raw:string,passphrase:string,overwrite = false): Promise<void> {
    const generation = this.#start();
    try {
      const expected = await this.store.read();
      if (expected !== null && !overwrite) throw new Error("Explicit overwrite confirmation required");
      await open(raw,passphrase,this.validate);
      this.#check(generation);
      if (!await this.store.compareAndSwap(expected,raw)) throw new Error("Concurrent vault change");
      this.lock();
    } finally { this.#busy = false; }
  }
}

/** Browser adapter. The ciphertext is the only stored value. */
export class IndexedDbStore implements RecordStore {
  private constructor(private readonly db:IDBDatabase) {}
  static connect(name = "splitlume-vault"): Promise<IndexedDbStore> {
    return new Promise((resolve,reject) => {
      const request = indexedDB.open(name,1);
      request.onupgradeneeded = () => request.result.createObjectStore("vault");
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Database upgrade blocked"));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => db.close();
        resolve(new IndexedDbStore(db));
      };
    });
  }
  close(): void { this.db.close(); }
  read(): Promise<string|null> {
    return new Promise((resolve,reject) => {
      const tx = this.db.transaction("vault","readonly");
      const request = tx.objectStore("vault").get("record");
      tx.oncomplete = () => resolve(request.result === undefined ? null : request.result as string);
      tx.onabort = () => reject(tx.error ?? new Error("Read aborted"));
      tx.onerror = () => reject(tx.error);
    });
  }
  compareAndSwap(expected:string|null,next:string|null): Promise<boolean> {
    return new Promise((resolve,reject) => {
      const tx = this.db.transaction("vault","readwrite");
      const store = tx.objectStore("vault");
      const request = store.get("record");
      let changed = false;
      request.onsuccess = () => {
        if ((request.result ?? null) === expected) {
          if(next===null)store.delete("record");else store.put(next,"record");
          changed = true;
        }
      };
      tx.oncomplete = () => resolve(changed);
      tx.onabort = () => reject(tx.error ?? new Error("Write aborted"));
      tx.onerror = () => reject(tx.error);
    });
  }
}
