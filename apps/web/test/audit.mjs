import assert from "node:assert/strict";
import {chromium} from "playwright";
import {encryptGroupSnapshot} from "../.test-build/packages/vault/src/index.js";
import {validateGroupSnapshot} from "../.test-build/packages/local-data/src/index.js";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:390,height:844},bypassCSP:true});
const page=await context.newPage();
const url="http://127.0.0.1:8765/";
const pass="quality audit test passphrase";
const click=async name=>page.getByRole("button",{name,exact:true}).click();
const fill=async(name,value)=>page.getByLabel(name,{exact:true}).fill(value);
const heading=async name=>page.getByRole("heading",{name,exact:true,level:1}).waitFor();
const failures=[];
async function audit(screen){
 for(const colorScheme of ["light","dark"]){
  await page.emulateMedia({colorScheme});
  if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({path:require.resolve("axe-core/axe.min.js")});
  const result=await page.evaluate(async()=>window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}}));
  console.log(screen+" / "+colorScheme+": "+result.violations.length+" violations, "+result.incomplete.length+" manual review items");
  for(const v of result.violations)failures.push({screen,colorScheme,id:v.id,impact:v.impact,targets:v.nodes.map(n=>n.target),summary:v.nodes.map(n=>n.failureSummary)});
 }
}
try{
 await page.goto(url);await heading("Create your local profile");await audit("Onboarding");
 await fill("Your name","Audit profile");await fill("Passphrase",pass);await click("Create profile");await heading("Overview");await audit("Overview");
 await click("Groups");await fill("Group name","Audit trip");await click("Create group");await page.getByRole("button",{name:"Open group: Audit trip",exact:true}).waitFor();await audit("Groups");
 await click("Open group: Audit trip");await fill("Participant name","Alex");await click("Add participant");await page.getByLabel("Include Alex",{exact:true}).waitFor();
 await fill("Description","Dinner");await fill("Total amount (₹)","100.00");await fill("Paid by Audit profile","100.00");await click("Add expense");await page.getByText("Alex pays Audit profile: ₹50.00",{exact:true}).waitFor();await audit("Expense detail");
 await click("Edit expense: Dinner");await page.getByRole("button",{name:"Save expense",exact:true}).waitFor();await audit("Expense edit");
 await click("Cancel edit");await fill("Settlement amount (₹)","50.00");await click("Record settlement");
 await page.getByText("Everyone is settled up.",{exact:true}).waitFor();
 page.once("dialog",dialog=>dialog.accept());await click("Mark departed: Alex");await page.getByText("Alex (departed)",{exact:true}).waitFor();await audit("Departed member");
 await click("Archive group");await page.getByRole("button",{name:"Restore group",exact:true}).waitFor();await audit("Archived group");
 await click("Back to groups");await page.getByRole("button",{name:"Open archived group: Audit trip",exact:true}).waitFor();await audit("Archived list");
 await fill("Friend name","Taylor");await click("Add friend");await page.getByRole("button",{name:"Open friend: Taylor",exact:true}).waitFor();await audit("Friends list");
 await click("Open friend: Taylor");await page.getByLabel("Paid by Taylor",{exact:true}).waitFor();await audit("Friend detail");
 await click("Groups");await audit("Group import form");
 const shared={version:1,kind:"splitlume-group-snapshot",group:{id:"audit-import",name:"Shared audit trip",currency:"INR",people:[{id:"x",name:"Recipient"},{id:"y",name:"Friend"}],entries:[]}};
 const encrypted=await encryptGroupSnapshot(pass,shared,validateGroupSnapshot);
 await page.getByLabel("Encrypted group snapshot file",{exact:true}).setInputFiles({name:"group.json",mimeType:"application/json",buffer:Buffer.from(encrypted)});
 await fill("Snapshot import passphrase",pass);await click("Preview group import");
 await page.getByRole("heading",{name:"Review group import",exact:true}).waitFor();await audit("Group import preview");
 await click("Cancel import");
 await click("Activity");await heading("Activity");await audit("Activity");
 await click("Settings");await heading("Settings");await audit("Settings");
 await click("Lock vault");await heading("Welcome back");await audit("Unlock");
 assert.deepEqual(failures,[],"Automated WCAG A/AA audit failed: "+JSON.stringify(failures));
}finally{await browser.close()}
