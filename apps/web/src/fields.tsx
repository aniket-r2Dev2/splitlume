import type {FormEvent,InputHTMLAttributes,ReactNode} from "react";
export function Field({label,...props}:InputHTMLAttributes<HTMLInputElement>&{label:string}){
 return <label>{label}<input type="text" autoComplete="off" maxLength={120} required {...props}/></label>;
}
export function Money({label,...props}:InputHTMLAttributes<HTMLInputElement>&{label:string}){
 return <Field label={label} inputMode="decimal" {...props}/>;
}
export function Submit({children}:{children:ReactNode}){return <button type="submit" className="primary">{children}</button>}
export function capture(e:FormEvent<HTMLFormElement>){e.preventDefault();return new FormData(e.currentTarget)}
