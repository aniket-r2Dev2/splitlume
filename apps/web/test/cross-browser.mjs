import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";
const engines={chromium,firefox,webkit};
const engine=process.argv[2];
assert.ok(Object.hasOwn(engines,engine),"Unknown browser");
const browser=await engines[engine].launch();
const context=await browser.newContext({viewport:{width:390,height:844},colorScheme:"light",serviceWorkers:"allow"});
const page=await context.newPage();
const pass="cross browser test passphrase";
const url="http://127.0.0.1:8765/";
const heading=async name=>{await page.getByRole("heading",{name,exact:true,level:1}).waitFor()};
const click=async name=>page.getByRole("button",{name,exact:true}).click();
const fill=async (name,value)=>page.getByLabel(name,{exact:true}).fill(value);
const visible=async text=>page.getByText(text,{exact:true}).first().waitFor();
try{
 await page.goto(url);await heading("Create your local profile");
 assert.equal(await page.locator("#main").getAttribute("data-renderer"),"native");
 assert.equal(await page.evaluate(()=>performance.getEntriesByType("resource").some(e=>/\/modules\/chunks\/shell-/.test(e.name))),false,"Cold authentication must not load the React shell");
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Cold authentication overflow at "+width);
 }
 await page.setViewportSize({width:390,height:844});
 await fill("Your name","Browser owner");await fill("Passphrase",pass);await click("Create profile");await heading("Overview");
 await page.locator('[data-view="overview"]').waitFor();await visible("No balances yet. Create a group to begin.");
 await click("Lock vault");await heading("Welcome back");
 assert.equal(await page.locator("#main").getAttribute("data-renderer"),"react");
 assert.equal(await page.getByLabel("Passphrase",{exact:true}).inputValue(),"");
 await fill("Passphrase","incorrect test passphrase");await click("Unlock");
 await visible("Cannot unlock. Check your passphrase and try again.");
 assert.equal(await page.getByLabel("Passphrase",{exact:true}).inputValue(),"");
 assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute("role")),"alert");
 await fill("Passphrase",pass);await click("Unlock");await heading("Overview");
 await click("Activity");await visible("No recorded entries yet.");
 await click("Groups");await fill("Group name","Offline trip");await click("Create group");
 await page.locator('[data-view="groups"]').waitFor();
 await click("Open group: Offline trip");await fill("Participant name","Alex");await click("Add participant");await page.getByLabel("Include Alex",{exact:true}).waitFor();
 await fill("Participant name","Unused");await click("Add participant");await page.getByLabel("Include Unused",{exact:true}).waitFor();
 page.once("dialog",dialog=>dialog.accept());await click("Remove Unused");await page.getByLabel("Include Unused",{exact:true}).waitFor({state:"detached"});
 await page.getByLabel("Split method",{exact:true}).selectOption("exact");await page.getByLabel("Share for Alex",{exact:true}).waitFor();
 await page.getByLabel("Include Alex",{exact:true}).uncheck();await page.getByLabel("Share for Alex",{exact:true}).waitFor({state:"hidden"});
 await page.getByLabel("Include Alex",{exact:true}).check();await page.getByLabel("Share for Alex",{exact:true}).waitFor();
 await page.getByLabel("Split method",{exact:true}).selectOption("equal");await page.getByLabel("Share for Alex",{exact:true}).waitFor({state:"hidden"});
 await fill("Description","Dinner");await fill("Total amount (₹)","100.00");await fill("Paid by Browser owner","100.00");
 await page.getByLabel("Split method",{exact:true}).selectOption("percentage");
 await fill("Percentage for Browser owner","60");await fill("Percentage for Alex","39");await click("Add expense");
 await visible("Could not save. Check amounts, participants and exact totals, then try again.");
 await fill("Description","Dinner");await fill("Total amount (₹)","100.00");await fill("Paid by Browser owner","100.00");
 await page.getByLabel("Split method",{exact:true}).selectOption("percentage");
 await fill("Percentage for Browser owner","60");await fill("Percentage for Alex","40");await click("Add expense");await visible("Alex pays Browser owner: ₹40.00");
 await click("Edit expense: Dinner");assert.equal(await page.getByLabel("Split method",{exact:true}).inputValue(),"exact");
 assert.equal(await page.getByLabel("Share for Alex",{exact:true}).inputValue(),"40.00");
 await page.getByLabel("Split method",{exact:true}).selectOption("weighted");
 await fill("Weight for Browser owner","1");await fill("Weight for Alex","1");await click("Save expense");
 await visible("Alex pays Browser owner: ₹50.00");
 await click("Edit expense: Dinner");
 await page.getByLabel("Split method",{exact:true}).selectOption("adjustment");
 await fill("Extra for Browser owner","100.01");await click("Save expense");
 await visible("Could not save. Check amounts, participants and exact totals, then try again.");
 await visible("Alex pays Browser owner: ₹50.00");
 assert.equal(await page.getByLabel("Share for Alex",{exact:true}).inputValue(),"50.00");
 await page.getByLabel("Split method",{exact:true}).selectOption("adjustment");
 await fill("Extra for Browser owner","20");await click("Save expense");
 await visible("Alex pays Browser owner: ₹40.00");
 await click("Edit expense: Dinner");
 assert.equal(await page.getByLabel("Share for Alex",{exact:true}).inputValue(),"40.00");
 await page.getByLabel("Split method",{exact:true}).selectOption("adjustment");
 await fill("Extra for Browser owner","20");await fill("Extra for Alex","20");await click("Save expense");
 await visible("Alex pays Browser owner: ₹50.00");
 assert.equal(await page.getByRole("button",{name:"Remove Alex",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Delete group",exact:true}).isDisabled(),true);
 await visible("Settle all participant balances before deleting this group.");
 await fill("New group name","Renamed offline trip");await click("Rename group");await page.getByRole("heading",{name:"Renamed offline trip",exact:true}).waitFor();
 await click("Activity");await visible("Renamed offline trip · Dinner · ₹100.00");
 await click("Groups");await click("Open group: Renamed offline trip");
 await fill("New group name","Offline trip");await click("Rename group");await page.getByRole("heading",{name:"Offline trip",exact:true}).waitFor();
 await visible("Alex pays Browser owner: ₹50.00");
 await click("Use direct repayments");await visible("Direct repayments: bilateral debts, including circular obligations.");
 await click("Archive group");await visible("Archived group. Restore to edit or settle balances.");
 assert.equal(await page.getByRole("button",{name:"Add expense",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Record settlement",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Delete group",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Use simplified repayments",exact:true}).count(),0);
 await visible("Alex pays Browser owner: ₹50.00");await click("Back to groups");await visible("No active groups.");
 await click("Open archived group: Offline trip");await visible("Archived group. Restore to edit or settle balances.");
 await click("Overview");await visible("You are owed: ₹50.00");
 await click("Activity");await visible("Offline trip · Dinner · ₹100.00");
 await click("Groups");await click("Open archived group: Offline trip");await click("Restore group");await page.getByRole("button",{name:"Add expense",exact:true}).waitFor();
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:900});
  const layout=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll("main *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>({tag:e.tagName,cls:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})).slice(0,15)}));
  assert.ok(layout.scroll<=layout.width,"Horizontal overflow at "+width+": "+JSON.stringify(layout));
 }
 for(const colorScheme of ["light","dark"]){
  await page.emulateMedia({colorScheme});
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()),colorScheme==="dark"?"#111816":"#fafaf9");
 }
 await click("Overview");await visible("You are owed: ₹50.00");await visible("You owe: ₹0.00");
 await click("Activity");await visible("Offline trip · Dinner · ₹100.00");
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
 await click("Settings");await page.locator('[data-view="settings"]').waitFor();await visible("Offline access ready.");
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Settings overflow at "+width);
 }
 const pendingBackup=page.waitForEvent("download");
 await click("Download encrypted backup");const backup=await pendingBackup;
 const backupPath=await backup.path();assert.ok(backupPath);
 await page.getByLabel("Profile name",{exact:true}).fill("Temporary owner");await click("Save profile name");await visible("Temporary owner");
 await fill("Current passphrase",pass);await fill("Type DELETE to confirm","NO");await click("Delete local data");await visible("Deletion failed. Check your passphrase and type DELETE exactly.");
 assert.equal(await page.getByLabel("Current passphrase",{exact:true}).inputValue(),"");
 await page.getByLabel("Encrypted backup file",{exact:true}).setInputFiles(backupPath);
 await fill("Backup passphrase",pass);await page.getByLabel("Replace existing local data",{exact:true}).check();await click("Restore backup");
 await heading("Welcome back");assert.equal(await page.locator("#main").getAttribute("data-renderer"),"react");await fill("Passphrase",pass);await click("Unlock");await heading("Overview");await visible("Welcome, Browser owner");await visible("You are owed: ₹50.00");
 // Prepare a separate local profile and independent offline cache before stopping the origin.
 const recipientContext=await browser.newContext({viewport:{width:390,height:844},colorScheme:"light",serviceWorkers:"allow"});
 const recipient=await recipientContext.newPage();
 const rClick=async name=>recipient.getByRole("button",{name,exact:true}).click();
 const rFill=async(name,value)=>recipient.getByLabel(name,{exact:true}).fill(value);
 const rVisible=async value=>recipient.getByText(value,{exact:true}).first().waitFor();
 const rHeading=async name=>recipient.getByRole("heading",{name,exact:true,level:1}).waitFor();
 await recipient.goto(url);await rHeading("Create your local profile");await rFill("Your name","Snapshot recipient");
 await rFill("Passphrase",pass);await rClick("Create profile");await rHeading("Overview");
 await recipient.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:30000});
 // Stop the origin itself: WebKit's emulated offline navigation can fail before
 // service-worker fetch dispatch. Verify the real outage independently.
 const serverPid=Number(process.env.SPLITLUME_TEST_SERVER_PID);
 assert.ok(Number.isSafeInteger(serverPid)&&serverPid>1,"Test server PID required");
 process.kill(serverPid,"SIGTERM");
 const deadline=Date.now()+5000;
 let unreachable=false;
 while(Date.now()<deadline){
  try{await fetch(url+"?origin-probe="+Date.now(),{signal:AbortSignal.timeout(500)})}
  catch{unreachable=true;break}
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 assert.ok(unreachable,"Origin must be unreachable during offline assertions");
 console.log("Origin unreachable; testing cached reload in "+engine);
 await page.reload();await heading("Welcome back");assert.equal(await page.locator("#main").getAttribute("data-renderer"),"native");await fill("Passphrase",pass);await click("Unlock");await heading("Overview");
 await click("Groups");await click("Open group: Offline trip");await visible("Alex pays Browser owner: ₹50.00");
 await visible("Direct repayments: bilateral debts, including circular obligations.");
 await click("Archive group");await visible("Archived group. Restore to edit or settle balances.");
 await page.reload();await heading("Welcome back");await fill("Passphrase",pass);await click("Unlock");await heading("Overview");await visible("You are owed: ₹50.00");
 await click("Groups");await click("Open archived group: Offline trip");await visible("Archived group. Restore to edit or settle balances.");
 await click("Restore group");await page.getByRole("button",{name:"Record settlement",exact:true}).waitFor();
 await click("Settings");await click("Undo last change");await page.getByRole("button",{name:"Undo last change",exact:true}).waitFor();
 await click("Groups");await click("Open archived group: Offline trip");await click("Restore group");await page.getByRole("button",{name:"Record settlement",exact:true}).waitFor();
 await fill("Settlement amount (₹)","50.00");await click("Record settlement");await visible("Everyone is settled up.");
 await page.reload();await heading("Welcome back");await fill("Passphrase",pass);await click("Unlock");await heading("Overview");
 await page.locator('[data-view="overview"]').waitFor();await visible("You are owed: ₹0.00");
 await click("Activity");await visible("Offline trip · Dinner · ₹100.00");await visible("Offline trip · Settlement · ₹50.00");
 await click("Groups");await click("Open group: Offline trip");await visible("Everyone is settled up.");
 await page.getByRole("button",{name:"Delete group",exact:true}).waitFor();
 assert.equal(await page.getByRole("button",{name:"Delete group",exact:true}).isEnabled(),true);
 page.once("dialog",dialog=>dialog.dismiss());await click("Delete group");await visible("Everyone is settled up.");
 page.once("dialog",dialog=>dialog.accept());await click("Delete group");await visible("No groups yet.");
 await click("Activity");await visible("No recorded entries yet.");
 await page.reload();await heading("Welcome back");await fill("Passphrase",pass);await click("Unlock");await heading("Overview");
 await click("Groups");await visible("No groups yet.");
 await click("Settings");await click("Undo last change");await page.getByRole("button",{name:"Undo last change",exact:true}).waitFor();
 await click("Activity");await visible("Offline trip · Dinner · ₹100.00");await visible("Offline trip · Settlement · ₹50.00");
 await click("Groups");await click("Open group: Offline trip");await visible("Everyone is settled up.");
 await click("Back to groups");await fill("Group name","Repayment chain");await click("Create group");await click("Open group: Repayment chain");
 await fill("Participant name","Alex");await click("Add participant");await page.getByLabel("Include Alex",{exact:true}).waitFor();
 await fill("Participant name","Sam");await click("Add participant");await page.getByLabel("Include Sam",{exact:true}).waitFor();
 await fill("Description","Alex expense");await fill("Total amount (₹)","50.00");await fill("Paid by Browser owner","50.00");
 await page.getByLabel("Include Browser owner",{exact:true}).uncheck();await page.getByLabel("Include Sam",{exact:true}).uncheck();
 await click("Add expense");await visible("Alex pays Browser owner: ₹50.00");
 await fill("Description","Sam expense");await fill("Total amount (₹)","50.00");await fill("Paid by Alex","50.00");
 await page.getByLabel("Include Browser owner",{exact:true}).uncheck();await page.getByLabel("Include Alex",{exact:true}).uncheck();
 await click("Add expense");await visible("Sam pays Browser owner: ₹50.00");
 await click("Use direct repayments");await visible("Alex pays Browser owner: ₹50.00");await visible("Sam pays Alex: ₹50.00");
 assert.equal(await page.getByText("Sam pays Browser owner: ₹50.00",{exact:true}).count(),0);
 await click("Overview");await visible("You are owed: ₹50.00");
 await page.reload();await heading("Welcome back");await fill("Passphrase",pass);await click("Unlock");await heading("Overview");await visible("You are owed: ₹50.00");
 await click("Groups");await click("Open group: Repayment chain");await visible("Sam pays Alex: ₹50.00");
 await click("Use simplified repayments");await visible("Sam pays Browser owner: ₹50.00");
 await click("Settings");await click("Undo last change");await page.getByRole("button",{name:"Undo last change",exact:true}).waitFor();
 await click("Groups");await click("Open group: Repayment chain");await visible("Sam pays Alex: ₹50.00");await visible("Alex pays Browser owner: ₹50.00");
 await click("Settings");await page.locator('[data-view="settings"]').waitFor();await visible("Offline access ready.");

 // Friends are separate local two-person ledgers, even while the origin is unreachable.
 await click("Groups");await fill("Friend name","Taylor");await click("Add friend");await click("Open friend: Taylor");
 assert.equal(await page.getByRole("button",{name:"Add participant",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Remove Taylor",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Use direct repayments",exact:true}).count(),0);
 await fill("Description","Coffee");await fill("Total amount (₹)","80.00");await fill("Paid by Browser owner","80.00");
 await click("Add expense");await visible("Taylor pays Browser owner: ₹40.00");
 await fill("Description","Snack");await fill("Total amount (₹)","20.00");await fill("Paid by Taylor","20.00");
 await click("Add expense");await visible("Taylor pays Browser owner: ₹30.00");
 await click("Edit expense: Snack");await fill("Total amount (₹)","40.00");await fill("Paid by Taylor","40.00");await fill("Share for Browser owner","20.00");await fill("Share for Taylor","20.00");
 await click("Save expense");await visible("Taylor pays Browser owner: ₹20.00");
 await click("Back to groups");await visible("You are owed ₹20.00");
 await fill("Friend name","TAYLOR");await click("Add friend");await visible("Could not add friend. Use a distinct name or open an existing friend.");
 await click("Open friend: Taylor");await fill("New friend name","Taylor updated");await click("Rename friend");
 await page.getByRole("heading",{name:"Taylor updated",exact:true}).waitFor();
 await fill("Settlement amount (₹)","5.00");await click("Record settlement");await visible("Taylor updated pays Browser owner: ₹15.00");
 assert.equal(await page.getByRole("button",{name:"Delete friend",exact:true}).isDisabled(),true);
 await click("Archive friend");await visible("Archived friend. Restore to edit or settle balances.");
 assert.equal(await page.getByRole("button",{name:"Record settlement",exact:true}).count(),0);
 await click("Overview");await visible("You are owed: ₹65.00");
 await click("Activity");await visible("Friend: Taylor updated · Coffee · ₹80.00");await visible("Friend: Taylor updated · Settlement · ₹5.00");
 await page.reload();await heading("Welcome back");await fill("Passphrase",pass);await click("Unlock");await heading("Overview");
 await visible("You are owed: ₹65.00");await click("Groups");await click("Open archived friend: Taylor updated");await click("Restore friend");
 await fill("Settlement amount (₹)","15.00");await click("Record settlement");await visible("Everyone is settled up.");
 page.once("dialog",dialog=>dialog.accept());await click("Delete friend");await visible("No active friends yet.");
 await click("Settings");await click("Undo last change");await page.getByRole("button",{name:"Undo last change",exact:true}).waitFor();
 await click("Groups");await click("Open friend: Taylor updated");await visible("Everyone is settled up.");
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Friend detail overflow at "+width);
 }
 // Safe departure: preserve settled history, prevent new allocations, and allow explicit reactivation.
 await click("Groups");await fill("Group name","Departure trip");await click("Create group");await click("Open group: Departure trip");
 await fill("Participant name","Leaving");await click("Add participant");await page.getByLabel("Include Leaving",{exact:true}).waitFor();
 await fill("Participant name","Staying");await click("Add participant");await page.getByLabel("Include Staying",{exact:true}).waitFor();
 await fill("Description","Shared dinner");await fill("Total amount (₹)","100.00");await fill("Paid by Browser owner","100.00");
 await page.getByLabel("Include Staying",{exact:true}).uncheck();await click("Add expense");
 await visible("Leaving pays Browser owner: ₹50.00");
 assert.equal(await page.getByRole("button",{name:"Mark departed: Leaving",exact:true}).isDisabled(),true);
 await fill("Settlement amount (₹)","25.00");await click("Record settlement");await visible("Leaving pays Browser owner: ₹25.00");
 assert.equal(await page.getByRole("button",{name:"Mark departed: Leaving",exact:true}).isDisabled(),true);
 await fill("Settlement amount (₹)","25.00");await click("Record settlement");await visible("Everyone is settled up.");
 page.once("dialog",dialog=>dialog.dismiss());await click("Mark departed: Leaving");await page.getByLabel("Include Leaving",{exact:true}).waitFor();
 page.once("dialog",dialog=>dialog.accept());await click("Mark departed: Leaving");await visible("Leaving (departed)");
 assert.equal(await page.getByLabel("Include Leaving",{exact:true}).count(),0);
 assert.equal(await page.getByLabel("Paid by Leaving",{exact:true}).count(),0);
 assert.equal(await page.getByRole("option",{name:"Leaving",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Edit expense: Shared dinner",exact:true}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Delete entry: Shared dinner",exact:true}).count(),0);
 await visible("Read-only: departed member history.");
 await fill("Description","New purchase");await fill("Total amount (₹)","20.00");await fill("Paid by Browser owner","20.00");await click("Add expense");await visible("Staying pays Browser owner: ₹10.00");
 await click("Activity");await visible("Departure trip · Shared dinner · ₹100.00");await visible("Departure trip · New purchase · ₹20.00");
 await page.reload();await heading("Welcome back");await fill("Passphrase",pass);await click("Unlock");await heading("Overview");
 await click("Groups");await visible("2 active members · 4 entries");await click("Open group: Departure trip");
 await visible("Leaving (departed)");await visible("Staying pays Browser owner: ₹10.00");
 await click("Use direct repayments");await visible("Staying pays Browser owner: ₹10.00");
 page.once("dialog",dialog=>dialog.accept());await click("Reactivate Leaving");await page.getByLabel("Include Leaving",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Edit expense: Shared dinner",exact:true}).waitFor();
 await click("Settings");await click("Undo last change");await page.getByRole("button",{name:"Undo last change",exact:true}).waitFor();
 await click("Groups");await click("Open group: Departure trip");await visible("Leaving (departed)");
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Departed member overflow at "+width);
 }
 // The same encrypted group file works between independent local profiles with no origin.
 const transferPass="independent group snapshot passphrase";
 await fill("Snapshot passphrase",transferPass);await fill("Confirm snapshot passphrase",transferPass);
 const pendingSnapshot=page.waitForEvent("download");await click("Download encrypted group snapshot");
 const snapshotPath=await (await pendingSnapshot).path();assert.ok(snapshotPath);
 await rClick("Groups");
 async function preview(secret){
  await recipient.getByLabel("Encrypted group snapshot file",{exact:true}).setInputFiles(snapshotPath);
  await rFill("Snapshot import passphrase",secret);await rClick("Preview group import");
 }
 const previewError="Could not preview group. Check the file, passphrase, group limits and whether it already exists.";
 await preview("incorrect group snapshot passphrase");await rVisible(previewError);
 await preview(transferPass);await recipient.getByRole("heading",{name:"Review group import",exact:true}).waitFor();
 await recipient.getByRole("heading",{name:"Departure trip",exact:true}).waitFor();
 assert.equal(await recipient.getByRole("option",{name:"Leaving",exact:true}).count(),0);
 assert.equal(await recipient.getByLabel("Which participant are you?",{exact:true}).inputValue(),"");
 await rClick("Cancel import");await rVisible("No groups yet.");
 await preview(transferPass);await recipient.getByRole("heading",{name:"Review group import",exact:true}).waitFor();
 for(const width of [320,390,768,1440]){
  await recipient.setViewportSize({width,height:900});
  assert.ok(await recipient.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Import preview overflow at "+width);
 }
 await recipient.getByLabel("Which participant are you?",{exact:true}).selectOption({label:"Staying"});
 await recipient.getByLabel("I understand this is a separate local copy, not live sync.",{exact:true}).check();
 await rClick("Import group");await rVisible("Staying (you)");await rVisible("Leaving (departed)");
 await rVisible("Staying pays Browser owner: ₹10.00");
 assert.equal(await recipient.getByRole("button",{name:"Mark departed: Staying",exact:true}).count(),0);
 await rClick("Overview");await rVisible("You owe: ₹10.00");
 await rClick("Groups");await preview(transferPass);await rVisible(previewError);
 await recipient.reload();await rHeading("Welcome back");await rFill("Passphrase",pass);await rClick("Unlock");await rHeading("Overview");await rVisible("You owe: ₹10.00");
 await rClick("Groups");await rClick("Open group: Departure trip");await rVisible("Staying (you)");
 await rClick("Settings");await rClick("Undo last change");await rClick("Groups");await rVisible("No groups yet.");
 await visible("Staying pays Browser owner: ₹10.00");
 await recipientContext.close();
 console.log("PASS "+engine+": onboarding, expense, responsive themes, offline reload, settlement and persistence");
}finally{await browser.close()}
