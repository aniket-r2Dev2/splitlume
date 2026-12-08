import {useSyncExternalStore,type FormEvent} from "react";
import type {Snapshot} from "../../../packages/local-data/src/index.js";
import {Field,Submit,capture} from "./fields.js";
import {text} from "./group-forms.js";
import {Panel} from "./views.js";
import {pwaStatus} from "./pwa.js";
import {authCopy,passphraseMin,passphraseMax,type AuthActions} from "./auth-contract.js";

export type SettingsActions={
 backup:()=>void;undo:()=>void;rename:(name:string)=>void;exportData:(format:"JSON"|"CSV")=>void;
 restore:AuthActions["restore"];update:()=>void;persist:()=>void;
 erase:(pass:string,confirmation:string)=>void;
};
export type SettingsScreen={snapshot:Snapshot;exists:boolean;actions:SettingsActions};
function subscribe(listener:()=>void){
 window.addEventListener("splitlume-pwa-status",listener);
 return ()=>window.removeEventListener("splitlume-pwa-status",listener);
}
export function clearSecret(form:HTMLFormElement,name:string){
 const field=form.elements.namedItem(name);
 if(field instanceof HTMLInputElement)field.value="";
}
export function RestoreForm({exists,restore}:{exists:boolean;restore:SettingsActions["restore"]}){
 function submit(e:FormEvent<HTMLFormElement>){
  const form=e.currentTarget;
  const data=capture(e);
  const selected=data.get("file");
  const pass=text(data,"passphrase");
  clearSecret(form,"passphrase");
  restore(selected instanceof File&&selected.name?selected:undefined,pass,exists&&data.has("overwrite"));
 }
 return <form className="form" onSubmit={submit}>
  <h2>{authCopy.restoreTitle}</h2>
  <p className="muted">{authCopy.restoreNotice}</p>
  <Field label="Encrypted backup file" name="file" type="file" accept={authCopy.backupAccept}/>
  <Field label="Backup passphrase" name="passphrase" type="password" autoComplete="current-password" minLength={passphraseMin} maxLength={passphraseMax}/>
  {exists&&<label className="check"><input type="checkbox" name="overwrite" required/>{authCopy.restoreConsent}</label>}
  <Submit>{authCopy.restoreSubmit}</Submit>
 </form>;
}
export function Settings({snapshot,exists,actions}:SettingsScreen){
 const status=useSyncExternalStore(subscribe,pwaStatus,pwaStatus);
 function erase(e:FormEvent<HTMLFormElement>){
  const form=e.currentTarget;
  const data=capture(e);const pass=text(data,"passphrase");const confirmation=text(data,"confirmation");
  clearSecret(form,"passphrase");actions.erase(pass,confirmation);
 }
 return <div data-view="settings" className="settings-screen">
  <Panel title="Local profile">
   <p>{snapshot.profile.name}</p><p className="muted">Theme follows your system. The vault locks after five minutes of inactivity.</p>
   <button type="button" onClick={actions.backup}>Download encrypted backup</button>
   <button type="button" onClick={actions.undo}>Undo last change</button>
   <form className="form" onSubmit={e=>actions.rename(text(capture(e),"name").trim())}>
    <Field label="Profile name" name="name" autoComplete="name" defaultValue={snapshot.profile.name}/>
    <Submit>Save profile name</Submit>
   </form>
  </Panel>
  <Panel title="Data portability">
   <p className="notice">JSON and CSV exports are unencrypted and contain private financial information. CSV has one row per allocation; do not sum the repeated entry totals. Encrypted backups include undo history.</p>
   <button type="button" onClick={()=>actions.exportData("JSON")}>Export JSON</button>
   <button type="button" onClick={()=>actions.exportData("CSV")}>Export CSV</button>
   <RestoreForm exists={exists} restore={actions.restore}/>
  </Panel>
  <Panel title="Offline access">
   <p id="offline-status" role="status" className="muted">{status}</p>
   <p className="muted">After initial setup, your expenses remain available without internet. Install using your browser menu where supported. Updates activate after all app tabs close.</p>
   <button type="button" onClick={actions.update}>Check for app update</button>
  </Panel>
  <Panel title="Privacy and device storage">
   <p className="muted">Browser storage can be cleared or evicted. Back up regularly. Persistent storage is subject to browser approval.</p>
   <button type="button" onClick={actions.persist}>Request persistent storage</button>
   <form className="form" onSubmit={erase}>
    <h2>Delete local data</h2>
    <p className="notice">Removes the encrypted vault and undo history from this browser. This cannot be undone here. It does not remove downloaded backups or guarantee forensic erasure.</p>
    <Field label="Current passphrase" name="passphrase" type="password" autoComplete="current-password" maxLength={1024}/>
    <Field label="Type DELETE to confirm" name="confirmation"/>
    <button type="submit">Delete local data</button>
   </form>
  </Panel>
 </div>;
}
