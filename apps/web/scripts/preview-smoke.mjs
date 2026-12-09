import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {digest,validateManifest} from "./release-manifest.mjs";

const csp="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'";
const normalize=value=>value.split(";").map(x=>x.trim().replace(/\s+/g," ")).filter(Boolean).sort();
export function verifyHeaders(headers,path){
 assert.equal(headers.get("x-content-type-options")?.toLowerCase(),"nosniff");
 assert.equal(headers.get("referrer-policy"),"no-referrer");
 assert.equal(headers.get("x-frame-options")?.toUpperCase(),"DENY");
 assert.deepEqual(normalize(headers.get("content-security-policy")??""),normalize(csp),"Unexpected CSP for "+path);
 const permissions=(headers.get("permissions-policy")??"").split(",").map(s=>s.trim()).sort();
 assert.deepEqual(permissions,["camera=()","geolocation=()","microphone=()"]);
 if(path==="sw.js")assert.ok((headers.get("cache-control")??"").split(",").some(s=>s.trim().toLowerCase()==="no-store"),"Worker must not be stored in HTTP cache");
 if(path==="index.html")assert.match(headers.get("content-type")??"",/^text\/html\b/i);
 if(path.endsWith(".js"))assert.match(headers.get("content-type")??"",/^(?:application|text)\/(?:javascript|ecmascript)\b/i);
}
export async function smoke(base,manifest){
 validateManifest(manifest);
 const origin=new URL(base);
 assert.ok(origin.protocol==="https:"||(origin.protocol==="http:"&&origin.hostname==="127.0.0.1"),"HTTPS required except loopback CI");
 assert.ok(origin.pathname==="/"&&!origin.search&&!origin.hash&&!origin.username&&!origin.password,"Use a bare origin URL");
 for(const file of manifest.files){
  if(file.path==="_headers")continue; // configuration, not a publicly served asset
  const url=new URL(file.path==="index.html"?"./":file.path,origin);
  const response=await fetch(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,200,file.path);
  verifyHeaders(response.headers,file.path);
  const bytes=new Uint8Array(await response.arrayBuffer());
  assert.equal(bytes.length,file.bytes,file.path+" byte count");
  assert.equal(digest(bytes),file.sha256,file.path+" digest");
 }
 const redirect=await fetch(new URL("index.html",origin),{redirect:"manual",signal:AbortSignal.timeout(15000)});
 assert.ok([301,302,307,308].includes(redirect.status),"Expected canonical HTML redirect");
 assert.equal(new URL(redirect.headers.get("location")??"",origin).href,origin.href);
 console.log("PASS: hosted release "+manifest.revision+" ("+(manifest.files.length-1)+" public assets, canonical routing, hashes and security headers)");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 await smoke(process.argv[2],JSON.parse(await readFile(process.argv[3],"utf8")));
}
