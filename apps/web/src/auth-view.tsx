import type {FormEvent} from "react";
import {Field,Submit,capture} from "./fields.js";
import {text} from "./group-forms.js";
import {authCopy,passphraseMin,passphraseMax,type AuthScreen} from "./auth-contract.js";
import {RestoreForm,clearSecret} from "./settings-view.js";
import {Brand,Message} from "./ui.js";
export function Auth({exists,message,actions}:AuthScreen){
 function submit(e:FormEvent<HTMLFormElement>){
  const form=e.currentTarget;
  const data=capture(e);
  const pass=text(data,"passphrase");
  clearSecret(form,"passphrase");
  actions.authenticate(text(data,"name").trim(),pass);
 }
 return <main id="main" tabIndex={-1} className="auth" data-renderer="react">
  <section className="panel">
   <Brand/><h1>{authCopy.title(exists)}</h1><p className="muted">{authCopy.subtitle(exists)}</p>
   <form className="form" onSubmit={submit}>
    {!exists&&<Field label="Your name" name="name" autoComplete="name"/>}
    <Field label="Passphrase" name="passphrase" type="password" autoComplete={exists?"current-password":"new-password"} minLength={passphraseMin} maxLength={passphraseMax}/>
    <Submit>{authCopy.submit(exists)}</Submit>
   </form>
   <Message message={message}/>
   <p className="hint muted">{authCopy.privacy}</p>
   <RestoreForm exists={exists} restore={actions.restore}/>
  </section>
 </main>;
}
