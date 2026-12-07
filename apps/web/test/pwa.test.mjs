import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
test("manifest icons have matching PNG dimensions and purpose",async()=>{
 const m=JSON.parse(await readFile("dist/manifest.webmanifest","utf8"));
 assert.equal(m.display,"standalone");assert.equal(m.start_url,"./");
 for(const icon of m.icons){const png=await readFile("dist/"+icon.src);const size=Number(icon.sizes.split("x")[0]);assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a")}
 assert.ok(m.icons.some(i=>i.purpose==="maskable"));
});
test("release hash covers every cached asset and worker template",async()=>{
 const worker=await readFile("dist/sw.js","utf8");
 const release=JSON.parse(worker.match(/^const RELEASE=(.+);$/m)[1]);
 const assets=JSON.parse(worker.match(/^const ASSETS=(.+);$/m)[1]);
 const hash=createHash("sha256");hash.update(await readFile("sw.template.js","utf8"));
 for(const asset of assets){assert.match(asset,/^(?:index\.html|style\.css|manifest\.webmanifest|brand\.svg|icon-(?:192|512|maskable)\.png|modules\/.+\.js)$/);hash.update(asset);hash.update(await readFile("dist/"+asset))}
 assert.equal(hash.digest("hex").slice(0,24),release);assert.ok(assets.includes("modules/apps/web/src/main.js"));assert.ok(assets.some(p=>/^modules\/chunks\/shell-[^/]+\.js$/.test(p)),"Lazy React shell must be precached");
 assert.ok(!worker.includes("skipWaiting("));
});
