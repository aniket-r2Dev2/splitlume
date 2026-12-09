import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createServer} from "node:http";
import {collect,validateManifest,allowed} from "../scripts/release-manifest.mjs";
import {smoke} from "../scripts/preview-smoke.mjs";

const manifest=validateManifest({schema:1,revision:"a".repeat(40),files:await collect("dist")});
test("release manifest rejects unsafe paths, duplicate files and missing shell",()=>{
 for(const path of ["../secret","modules/../secret.js","modules//a.js","modules/a.js?x","index.html/","config.json"])assert.equal(allowed(path),false,path);
 assert.throws(()=>validateManifest({...manifest,files:[...manifest.files,manifest.files[0]]}));
 assert.throws(()=>validateManifest({...manifest,files:manifest.files.filter(f=>!f.path.includes("chunks/shell-"))}));
 assert.throws(()=>validateManifest({...manifest,revision:"main"}));
});
test("preview smoke detects tampering, wrong headers and unexpected redirects",async()=>{
 const data=new Map(await Promise.all(manifest.files.map(async f=>[f.path,await readFile("dist/"+f.path)])));
 const rules=new Map();
 for(const line of data.get("_headers").toString().split("\n")){
  if(!line.startsWith(" ")||!line.trim())continue;
  const i=line.indexOf(":");rules.set(line.slice(0,i).trim(),line.slice(i+1).trim());
 }
 let fault="";
 const server=createServer((req,res)=>{
  if(req.url==="/index.html"){res.writeHead(308,{Location:fault==="redirect"?"/wrong":"/"});res.end();return}
  const path=req.url==="/"?"index.html":req.url.slice(1);
  if(!data.has(path)){res.writeHead(404);res.end();return}
  for(const [name,value] of rules)res.setHeader(name,value);
  res.setHeader("Cache-Control",path==="sw.js"?(fault==="worker"?"no-cache":"no-store"):"no-cache");
  res.setHeader("Content-Type",path.endsWith(".js")?"text/javascript":path==="index.html"?"text/html":"application/octet-stream");
  if(fault==="csp")res.setHeader("Content-Security-Policy","default-src *");
  const bytes=Buffer.from(data.get(path));if(fault==="bytes"&&path==="index.html")bytes[0]^=1;
  res.end(bytes);
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const origin="http://127.0.0.1:"+server.address().port+"/";
 try{
  await smoke(origin,manifest);
  for(const value of ["bytes","csp","worker","redirect"]){fault=value;await assert.rejects(smoke(origin,manifest),undefined,value)}
 }finally{await new Promise(resolve=>server.close(resolve))}
});
