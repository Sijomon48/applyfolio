const {chromium}=require("playwright-core");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
(async()=>{
 const assetDir=process.argv[2];
 if(!assetDir)throw Error("Pass an extracted APK assets directory.");
 const browser=await chromium.launch({channel:"chrome"});
 try{
 let records=[],revision=0,lastBackup=0,exported;
 const context=await browser.newContext({viewport:{width:320,height:640},colorScheme:"dark",isMobile:true});
 const pg=await context.newPage();const errors=[],urls=[];
 pg.on("pageerror",e=>errors.push(e.message));
 await pg.exposeFunction("qaPhone",async req=>{
  if(req.op==="read")return {applications:records,revision,version:1};
  if(req.op==="write"){assert.equal(req.data.revision,revision);records=req.data.applications;return {revision:++revision};}
  if(req.op==="export"){exported=req.data;lastBackup=Date.now();return true;}
  if(req.op==="info")return lastBackup;
  throw Error("Unexpected operation");
 });
 await pg.addInitScript(()=>window.addEventListener("load",()=>setTimeout(()=>{
  const pair=new MessageChannel();
  pair.port1.onmessage=async e=>{const req=JSON.parse(e.data);const value=await window.qaPhone(req);pair.port1.postMessage(JSON.stringify({id:req.id,value}));};
  window.postMessage("applyfolio:ready",location.origin,[pair.port2]);
 },0)));
 await pg.route("**/*",async r=>{
  const u=new URL(r.request().url());urls.push(u.href);
  assert.equal(u.origin,"https://appassets.androidplatform.net");
  await r.fulfill({body:fs.readFileSync(path.join(assetDir,u.pathname)),contentType:u.pathname.endsWith("js")?"application/javascript":u.pathname.endsWith("css")?"text/css":"text/html"});
 });
 const btn=(name,scope=pg)=>scope.getByRole("button",{name,exact:true});
 await pg.goto("https://appassets.androidplatform.net/index.html");await btn("Add application").click();
 await pg.getByLabel("Company *").fill("例会社");await pg.getByLabel("Role *").fill("Integration");
 await pg.getByText("Additional details").click();await pg.getByLabel("Notes").fill("<b>literal, =formula</b>");
 await btn("Save application").click();await pg.getByRole("dialog").waitFor({state:"hidden"});
 assert.equal(records.length,1);assert.equal(records[0].stage,"To apply");
 await btn("Mark as applied").click();await btn("Confirm submission").click();await pg.getByRole("dialog").waitFor({state:"hidden"});
 const original=structuredClone(records);assert.equal(records.length,1);assert.equal(records[0].stage,"Applied");
 await btn("Backup").click();await pg.getByLabel("Backup passphrase",{exact:true}).fill("synthetic long passphrase");
 await pg.getByLabel("Confirm passphrase for export").fill("synthetic long passphrase");
 await btn("Save encrypted backup").click();await pg.getByRole("dialog").waitFor({state:"hidden"});
 assert.equal(JSON.parse(exported.contents).format,"applyfolio-encrypted");
 const file={name:"synthetic.encrypted.json",mimeType:"application/json",buffer:Buffer.from(exported.contents)};
 records=[];revision++;await pg.reload();await btn("Backup").click();
 await pg.getByLabel("Restore from backup").setInputFiles(file);await pg.getByLabel("Backup passphrase",{exact:true}).fill("wrong passphrase");
 await btn("Preview restore").click();await pg.getByRole("alert").getByText("Incorrect passphrase",{exact:false}).waitFor();assert.equal(records.length,0);
 await pg.getByLabel("Backup passphrase",{exact:true}).fill("synthetic long passphrase");await btn("Preview restore").click();await btn("Restore new jobs").click();
 await pg.getByRole("dialog").waitFor({state:"hidden"});assert.deepEqual(records,original);
 await btn("Backup").click();await pg.getByLabel("Restore from backup").setInputFiles({name:"duplicate.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({version:1,applications:[...records,{}]}))});
 await btn("Preview restore").click();await pg.getByText("0 new · 1 existing · 1 invalid.",{exact:false}).waitFor();
 assert(await btn("Restore new jobs").isDisabled());await btn("Close").click();
 assert(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
 console.log("PASS: packaged 320px dark-mode UI, add/apply, encrypted export/import with simulated native file transport, wrong password, invalid/duplicate preview, no remote requests.");
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
