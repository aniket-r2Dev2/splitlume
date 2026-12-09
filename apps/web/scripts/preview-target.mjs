import assert from "node:assert/strict";
export function previewOrigin(value){
 const url=new URL(value);
 assert.ok(!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname==="/","Expected bare origin");
 const local=url.protocol==="http:"&&url.hostname==="127.0.0.1"&&!!url.port;
 const preview=url.protocol==="https:"&&!url.port&&/^[a-f0-9]{8}\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.pages\.dev$/.test(url.hostname);
 assert.ok(local||preview,"Use loopback CI or the unique HTTPS Pages deployment URL, not production or a branch alias");
 return url.href;
}
