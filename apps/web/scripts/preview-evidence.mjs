import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
export function verifyEvidence(revision,runId,run,checks,workflows){
 assert.match(revision,/^[a-f0-9]{40}$/);assert.match(runId,/^[0-9]+$/);
 const good=x=>x.head_sha===revision&&x.event==="push"&&x.head_branch==="main"&&x.status==="completed"&&x.conclusion==="success";
 assert.ok(good(run)&&String(run.id)===runId&&run.name==="Web application","Release must be a successful main push web run");
 const names=["Web application","Documentation and branding","Local vault","Shared ledger","Local data integration"];
 for(const name of names)assert.ok(workflows.some(x=>x.name===name&&good(x)),"Missing successful workflow: "+name);
 const required=["web","cross-browser (chromium)","cross-browser (firefox)","cross-browser (webkit)","quality-audits","validate","vault","ledger","local-data"];
 for(const name of required)assert.ok(checks.some(x=>x.name===name&&x.head_sha===revision&&x.status==="completed"&&x.conclusion==="success"),"Missing successful check: "+name);
 assert.ok(checks.filter(x=>required.includes(x.name)).every(x=>x.head_sha===revision&&x.status==="completed"&&x.conclusion==="success"),"Required check not green");
 assert.ok(Number.isSafeInteger(run.run_attempt)&&run.run_attempt>=1);
 return "splitlume-web-"+revision+"-"+run.run_attempt;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [revision,runId,dir]=process.argv.slice(2);
 const load=async file=>JSON.parse(await readFile(dir+"/"+file,"utf8"));
 console.log(verifyEvidence(revision,runId,await load("run.json"),(await load("checks.json")).check_runs,(await load("workflows.json")).workflow_runs));
}
