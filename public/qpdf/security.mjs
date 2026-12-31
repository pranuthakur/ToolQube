import createModule from "./qpdf.mjs";

const invalid = "Invalid or damaged PDF. Choose a complete, readable PDF.";
const unsupported = "Unsupported PDF encryption. Use a standard password-protected PDF.";
const fail = error => self.postMessage({ error });

async function processPdf({file, password, protect}) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes("%PDF-") ||
      !new TextDecoder().decode(bytes.subarray(-4096)).includes("%%EOF")) return fail(invalid);

  // One isolated memory filesystem per invocation. Never forward qpdf diagnostics.
  async function run(args, job) {
    let wrong = false, unknown = false, damaged = false;
    const mod = await createModule({
      thisProgram: "qpdf",
      print() {},
      printErr(line) {
        wrong ||= /invalid password/i.test(line);
        unknown ||= /unsupported|not supported|unknown encryption/i.test(line);
        damaged ||= !!line.trim();
      }
    });
    // Report engine readiness so first-run WASM fetch/instantiate shows progress.
    self.postMessage({ progress: job ? 70 : 35 });
    mod.FS.writeFile("input.pdf", bytes);
    if (job) mod.FS.writeFile("options.json", JSON.stringify(job));
    let code;
    try {
      code = mod.callMain(args) ?? 0;
    } catch (e) {
      if (typeof e?.status !== "number") throw e;
      code = e.status;
    }
    return {code, wrong, unknown, damaged, output: () => mod.FS.readFile("output.pdf")};
  }

  const status = await run(["--requires-password", "--suppress-recovery", "input.pdf"]);
  if (status.unknown) return fail(unsupported);
  if (status.damaged || ![0,2,3].includes(status.code)) return fail(invalid);
  if (protect && status.code !== 2) return fail("Already encrypted. Unlock this PDF first.");
  if (!protect && status.code === 2) return fail("This PDF is already unencrypted.");
  if (!protect && status.code === 3) return fail("This PDF opens without a password. Permission-only restrictions are unsupported.");
  self.postMessage({progress: 55});
  const job = {inputFile:"input.pdf", outputFile:"output.pdf", suppressRecovery:"",
    ...(protect ? {encrypt:{userPassword:password, ownerPassword:crypto.randomUUID(), "256bit":{}}}
      : {password, decrypt:"", suppressPasswordRecovery:""})};
  const result = await run(["--job-json-file=options.json"], job);
  if (result.wrong) return fail("Incorrect password. Try again.");
  if (result.unknown) return fail(unsupported);
  if (result.code !== 0 || result.damaged) return fail(invalid);
  const output = result.output();
  self.postMessage({output}, [output.buffer]);
}

self.onmessage = ({data}) => processPdf(data).catch(() => fail("Could not process this PDF. Check browser support and available memory."));
