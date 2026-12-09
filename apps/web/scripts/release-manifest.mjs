import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {pathToFileURL} from "node:url";

export const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
export const allowed=path=>/^(?:index\.html|style\.css|manifest\.webmanifest|brand\.svg|icon-(?:192|512|maskable)\.png|sw\.js|_headers|modules\/(?:[\w.-]+\/)*[\w.-]+\.js)$/.test(path)&&!path.split("/").some(p=>p===".."||p===".");
export async function collect(dir,prefix=""){
 const files=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=prefix+entry.name;
  if(entry.isDirectory())files.push(...await collect(join(dir,entry.name),path+"/"));
  else{
   assert.ok(entry.isFile()&&allowed(path),"Unexpected release artifact: "+path);
   const bytes=await readFile(join(dir,entry.name));
   files.push({path,bytes:bytes.length,sha256:digest(bytes)});
  }
 }
 return files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export function validateManifest(manifest){
 assert.equal(manifest.schema,1);
 assert.match(manifest.revision,/^[a-f0-9]{40}$/);
 assert.ok(Array.isArray(manifest.files));
 const names=new Set();
 for(const file of manifest.files){
  assert.ok(typeof file.path==="string"&&allowed(file.path)&&!names.has(file.path),"Invalid or duplicate path");
  names.add(file.path);
  assert.ok(Number.isSafeInteger(file.bytes)&&file.bytes>0);
  assert.match(file.sha256,/^[a-f0-9]{64}$/);
 }
 for(const path of ["index.html","sw.js","_headers","style.css","manifest.webmanifest","brand.svg","icon-192.png","icon-512.png","icon-maskable.png","modules/apps/web/src/main.js"])assert.ok(names.has(path),"Missing "+path);
 assert.ok([...names].some(p=>/^modules\/chunks\/shell-[\w-]+\.js$/.test(p)),"Missing lazy shell");
 return manifest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [mode,revision]=process.argv.slice(2);
 assert.match(revision,/^[a-f0-9]{40}$/);
 const expected=validateManifest({schema:1,revision,files:await collect("dist")});
 if(mode==="write")await writeFile("release-manifest.json",JSON.stringify(expected,null,2)+"\n");
 else if(mode==="verify")assert.deepEqual(JSON.parse(await readFile("release-manifest.json","utf8")),expected,"Release changed after smoke tests");
 else throw Error("Use write or verify");
 console.log("PASS: release "+mode+" for "+revision+" ("+expected.files.length+" files)");
}
