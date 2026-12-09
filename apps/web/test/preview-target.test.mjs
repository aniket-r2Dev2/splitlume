import test from "node:test";
import assert from "node:assert/strict";
import {previewOrigin} from "../scripts/preview-target.mjs";
test("isolated preview URL accepts only unique Pages deployment and loopback origins",()=>{
 assert.equal(previewOrigin("https://abcd1234.splitlume.pages.dev"),"https://abcd1234.splitlume.pages.dev/");
 assert.equal(previewOrigin("http://127.0.0.1:8765/"),"http://127.0.0.1:8765/");
 for(const url of ["https://splitlume.heyaniket.com/","https://splitlume.pages.dev/","https://main.splitlume.pages.dev/","https://abcd1234.splitlume.pages.dev.evil.example/","http://abcd1234.splitlume.pages.dev/","https://abcd1234.splitlume.pages.dev/path","https://abcd1234.splitlume.pages.dev/?x","https://user@abcd1234.splitlume.pages.dev/","https://abcd1234.splitlume.pages.dev:444/","http://192.168.1.1:8765/"])assert.throws(()=>previewOrigin(url),undefined,url);
});
