export function Brand(){
 return <div className="brand"><img src="./brand.svg" alt=""/><span>splitlume</span></div>;
}
export function Message({message}:{message:string}){
 return <p className="error" role="alert" tabIndex={-1}>{message}</p>;
}
