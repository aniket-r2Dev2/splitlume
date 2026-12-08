export const authCopy={
 title:(exists:boolean)=>exists?"Welcome back":"Create your local profile",
 subtitle:(exists:boolean)=>exists?"Unlock your encrypted data on this device.":"Split expenses. Keep life simple.",
 submit:(exists:boolean)=>exists?"Unlock":"Create profile",
 privacy:"Your data is encrypted on this device. No online account is required. Keep your passphrase and encrypted backups safe; there is no remote recovery.",
 restoreTitle:"Restore encrypted backup",
 restoreNotice:"Restoring replaces existing data, including undo history. Keep an independent backup first.",
 restoreConsent:"Replace existing local data",
 restoreSubmit:"Restore backup",
 backupAccept:".json,application/json"
} as const;
export const passphraseMin=12;
export const passphraseMax=1024;
export type AuthActions={
 authenticate:(name:string,pass:string)=>void;
 restore:(file:File|undefined,pass:string,overwrite:boolean)=>void;
};
export type AuthScreen={exists:boolean;message:string;actions:AuthActions};
