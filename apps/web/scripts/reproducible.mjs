import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readdir,readFile,rm} from "node:fs/promises";
import {join} from "node:path";
import {execFileSync} from "node:child_process";

async function manifest(dir,prefix=""){
 const files=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const relative=prefix+entry.name;
  const path=join(dir,entry.name);
  if(entry.isDirectory())files.push(...await manifest(path,relative+"/"));
  else{
   assert.ok(entry.isFile(),"Unexpected artifact type: "+relative);
   const bytes=await readFile(path);
   files.push({path:relative,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});
  }
 }
 return files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
const first=await manifest("dist");
assert.ok(first.some(f=>f.path==="index.html")&&first.some(f=>f.path==="sw.js"),"Expected release files missing");
await rm("dist",{recursive:true,force:true});
await rm(".test-build",{recursive:true,force:true});
execFileSync(process.platform==="win32"?"npm.cmd":"npm",["run","build"],{stdio:"inherit"});
const second=await manifest("dist");
assert.deepEqual(second,first,"Clean rebuild differs from original release");
console.log("PASS: reproducible production build ("+second.length+" files, identical paths, sizes and SHA-256 digests)");
console.log("Release manifest SHA-256: "+createHash("sha256").update(JSON.stringify(second)).digest("hex"));
