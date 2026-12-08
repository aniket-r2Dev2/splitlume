import {createRoot,type Root} from "react-dom/client";
import {flushSync} from "react-dom";
import type {Snapshot} from "../../../packages/local-data/src/index.js";
import {Overview,Activity} from "./views.js";
import {Groups,type GroupScreen} from "./group-views.js";
import {Settings,type SettingsScreen} from "./settings-view.js";
import {Auth} from "./auth-view.js";
import type {AuthScreen} from "./auth-contract.js";
import {Brand,Message} from "./ui.js";

export const tabs=["Overview","Groups","Activity","Settings"] as const;
export type Tab=(typeof tabs)[number];

function Navigation({page,onNavigate}:{page:Tab;onNavigate:(tab:Tab)=>void}){
 return <nav aria-label="Main navigation">{tabs.map(tab=><button key={tab} type="button" aria-current={page===tab?"page":undefined} onClick={()=>onNavigate(tab)}>{tab}</button>)}</nav>;
}
export type ScreenContent={kind:"overview"|"activity";snapshot:Snapshot}|({kind:"groups"}&GroupScreen)|({kind:"settings"}&SettingsScreen);
type ShellProps={page:Tab;message:string;content:ScreenContent;onNavigate:(tab:Tab)=>void;onLock:()=>void};
function Shell({page,message,content,onNavigate,onLock}:ShellProps){
 return <div className="shell" data-renderer="react">
  <aside><Brand/><Navigation page={page} onNavigate={onNavigate}/></aside>
  <main id="main" tabIndex={-1}>
   <header className="top"><h1>{page}</h1><button type="button" onClick={onLock}>Lock vault</button></header>
   <Message message={message}/>
   {content.kind==="settings"?<Settings {...content}/>:content.kind==="groups"?<Groups {...content}/>:content.kind==="overview"?<Overview snapshot={content.snapshot}/>:<Activity snapshot={content.snapshot}/>}
  </main>
 </div>;
}
let root:Root|undefined;
function getRoot(){return root??=createRoot(document.querySelector<HTMLDivElement>("#app")!)}
let revision=0;
// Synchronous commit preserves the controller's explicit post-render focus behavior.
// Remount the screen to clear disabled controls and avoid stale form state.
export function mountShell(props:ShellProps){
 flushSync(()=>getRoot().render(<Shell key={++revision} {...props}/>));
}
export function mountAuth(props:AuthScreen){
 flushSync(()=>getRoot().render(<Auth key={++revision} {...props}/>));
}
export function disposeShell(){
 if(root){const current=root;flushSync(()=>current.unmount());root=undefined}
}
