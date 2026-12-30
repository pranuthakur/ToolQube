import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

test.use({trace:"off", screenshot:"off", video:"off"});
test("PDF password protection and authorized unlock preserve rendered and editable content", async ({page,browserName,browser}) => {
  test.setTimeout(240000);
  const root = path.resolve("audit-logs/pre-release-phase-6c",browserName);
  mkdirSync(root,{recursive:true});
  const secret = "Café-東京-2026-long";
  function check(name:string) {
    const evidence = execFileSync("python",["qa/pdf-password-check.py",root,name],{input:secret});
    if (name !== "create") writeFileSync(path.join(root,name+".json"),evidence);
  }
  check("create");
  const source = readFileSync(path.join(root,"source.pdf"));
  let leaked = false;
  page.on("console",m=>{leaked ||= m.text().includes(secret)});
  page.on("request",r=>{leaked ||= r.url().includes(encodeURIComponent(secret)) || !!r.postData()?.includes(secret)});
  await page.addInitScript(()=>{
    const urls = new Set<string>();
    const create = URL.createObjectURL, revoke = URL.revokeObjectURL;
    URL.createObjectURL = blob => {const u=create(blob); urls.add(u); return u;};
    URL.revokeObjectURL = url => {urls.delete(url); revoke(url);};
    Object.assign(window,{activeUrls:()=>urls.size});
  });
  const button = (name:string)=>page.getByRole("button",{name,exact:true});
  const field = page.getByLabel("Password",{exact:true});
  const confirm = page.getByLabel("Confirm password",{exact:true});
  const upload = async(buffer:Buffer)=>{
    const sample = path.join(root,"sample.pdf");
    writeFileSync(sample,buffer);
    await page.locator('input[data-upload-ready="true"]').first().setInputFiles(sample);
    await expect(field).toBeVisible();
    expect(await field.inputValue() === "").toBe(true);
  };
  const submit = async(protect:boolean,value:string)=>{
    await field.fill(value);
    if(protect) await confirm.fill(value);
    await button(protect?"Protect PDF":"Unlock PDF").click();
  };
  const error = async(pattern:RegExp)=>{
    await expect(page.getByRole("alert").filter({hasText:pattern})).toBeVisible({timeout:15000});
    await expect(page.getByTestId("result-download")).toHaveCount(0);
  };
  const download = async(name:string)=>{
    const result = page.getByTestId("result-download");
    await expect(result).toBeVisible({timeout:30000});
    await expect(field).toHaveCount(0);
    const pending = page.waitForEvent("download");
    await result.click();
    await (await pending).saveAs(path.join(root,name));
    check(name);
    await button("Start over").click();
    await expect.poll(()=>page.workers().length).toBe(0);
    await expect.poll(()=>page.evaluate(()=> (window as unknown as {activeUrls:()=>number}).activeUrls()),{timeout:10000}).toBe(0);
    expect(await page.evaluate(s=>JSON.stringify([localStorage,sessionStorage]).includes(s),secret)).toBe(false);
    expect(leaked).toBe(false);
  };
  await page.goto("/tools/protect-pdf");
  await upload(source);
  await button("Protect PDF").click();
  await error(/Enter a password/);
  await field.fill("test");
  await button("Show password").click();
  await expect(field).toHaveAttribute("type","text");
  await button("Hide password").click();
  await button("Protect PDF").click();
  await error(/do not match/);
  await button("Reset").click();
  for(const bad of [Buffer.from("invalid"),source.subarray(0,400),Buffer.from("%PDF-1.7\nbroken\n%%EOF")]){
    await upload(bad);
    await submit(true,secret);
    await error(/Invalid or damaged/);
    await button("Reset").click();
  }
  await upload(source);
  await submit(true,secret);
  await download("protected.pdf");
  const encrypted=readFileSync(path.join(root,"protected.pdf"));
  await upload(encrypted);
  await submit(true,secret);
  await error(/Already encrypted/);
  await button("Reset").click();
  await upload(source);
  await submit(true,secret);
  await download("protected.pdf");
  expect(encrypted.equals(readFileSync(path.join(root,"protected.pdf")))).toBe(false);
  await page.goto("/tools/unlock-pdf");
  await upload(source);
  await submit(false,secret);
  await error(/already unencrypted/);
  await button("Reset").click();
  const unsupported = Buffer.from(encrypted);
  const handler = unsupported.lastIndexOf("/Standard");
  expect(handler).toBeGreaterThan(0);
  unsupported.write("/NotKnown",handler);
  await upload(unsupported);
  await submit(false,secret);
  await error(/Unsupported PDF encryption/);
  await button("Reset").click();
  await upload(encrypted);
  await button("Show password").click();
  await button("Hide password").click();
  await submit(false,"");
  await error(/Enter a password/);
  await submit(false,"incorrect");
  await error(/Incorrect password/);
  expect(await field.inputValue() === "").toBe(true);
  await submit(false,secret);
  await download("unlocked.pdf");
  await upload(readFileSync(path.join(root,"protected.pdf")));
  await submit(false,secret);
  await download("unlocked.pdf");
  writeFileSync(path.join(root,"browser.json"), JSON.stringify({browserName,version:browser.version(),inputBytes:source.length}));
});
