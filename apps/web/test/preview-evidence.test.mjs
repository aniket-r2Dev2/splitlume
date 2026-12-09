import test from "node:test";
import assert from "node:assert/strict";
import {verifyEvidence} from "../scripts/preview-evidence.mjs";
const sha="a".repeat(40);
const run={id:123,head_sha:sha,head_branch:"main",event:"push",status:"completed",conclusion:"success",name:"Web application",run_attempt:2};
const checks=["web","cross-browser (chromium)","cross-browser (firefox)","cross-browser (webkit)","quality-audits","validate","vault","ledger","local-data"].map(name=>({name,head_sha:sha,status:"completed",conclusion:"success"}));
const workflows=["Web application","Documentation and branding","Local vault","Shared ledger","Local data integration"].map(name=>({...run,name}));
test("preview release requires exact successful main evidence",()=>{
 assert.equal(verifyEvidence(sha,"123",run,checks,workflows),"splitlume-web-"+sha+"-2");
 for(const bad of [{...run,event:"pull_request"},{...run,head_branch:"feature"},{...run,head_sha:"b".repeat(40)},{...run,conclusion:"failure"},{...run,id:999}])assert.throws(()=>verifyEvidence(sha,"123",bad,checks,workflows));
 assert.throws(()=>verifyEvidence(sha,"123",run,checks.slice(1),workflows));
 assert.throws(()=>verifyEvidence(sha,"123",run,checks,workflows.slice(1)));
 assert.throws(()=>verifyEvidence(sha,"123",run,[...checks,{...checks[0],conclusion:"failure"}],workflows));
});
