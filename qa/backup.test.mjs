import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
const dir = await mkdtemp(path.join(tmpdir(), "applyfolio-unit-"));
for (const name of ["phone", "model", "backup"]) {
  const source = await readFile(
    new URL("../" + name + ".ts", import.meta.url),
    "utf8",
  );
  const js = ts
    .transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
      },
    })
    .outputText.replaceAll('"./phone"', '"./phone.mjs"')
    .replaceAll('"./model"', '"./model.mjs"');
  await writeFile(path.join(dir, name + ".mjs"), js);
}
const model = await import(pathToFileURL(path.join(dir, "model.mjs")));
assert.equal(model.safePostingLink("https://example.org/careers/role"), true);
for (const link of ["file:///private", "data:text/plain,example", "https://user:pass@example.org", "/relative", "intent://example"]) {
  assert.equal(model.safePostingLink(link), false);
}
const { encryptBackup, decryptBackup, previewRestore } = await import(
  pathToFileURL(path.join(dir, "backup.mjs"))
);
const record = {
  ...model.fresh(),
  company: "Acme 東京",
  role: "Developer",
  notes: "😀 <b>literal text</b>",
};
const pack = (applications) => JSON.stringify({ version: 1, applications });
const raw = pack([record]),
  pass = "synthetic test passphrase";
const sealed = await encryptBackup(raw, pass);
assert(!sealed.includes(record.company));
assert.notEqual(sealed, await encryptBackup(raw, pass));
assert.equal(await decryptBackup(sealed, pass), raw);
await assert.rejects(decryptBackup(sealed, "incorrect password"));
const damaged = JSON.parse(sealed);
damaged.data = (damaged.data[0] === "a" ? "b" : "a") + damaged.data.slice(1);
await assert.rejects(decryptBackup(JSON.stringify(damaged), pass));
await assert.rejects(encryptBackup(raw, "short"));
const conflicts = previewRestore(
  pack([
    record,
    { ...record, notes: "older edit" },
    { ...record, id: "wrong", applied: "2026-01-01" },
  ]),
  [record],
);
assert.deepEqual(conflicts, { added: [], existing: 2, invalid: 1 });
assert.equal(record.notes, "😀 <b>literal text</b>");
assert.throws(() =>
  model.parseBackup(pack([{ ...record, follow: "2026-01-01" }])),
);
assert.equal(
  model.zoneInstant("2026-12-10T14:00", "Asia/Kolkata"),
  "2026-12-10T08:30:00.000Z",
);
assert.throws(() => model.zoneInstant("2026-03-08T02:30", "America/New_York"));
const jobs = Array.from({ length: 5000 }, (_, i) => ({
  ...record,
  id: "qa-" + i,
  notes: record.notes.repeat(8),
}));
const start = performance.now();
const large = await encryptBackup(pack(jobs), pass);
const restored = previewRestore(await decryptBackup(large, pass), []);
assert.deepEqual(restored.added, jobs);
assert.equal(previewRestore(pack(jobs), jobs).existing, 5000);
console.log(
  "PASS backup authentication, Unicode, deduplication, schema rejection, time zones, DST and 5,000-record encrypted roundtrip. Roundtrip ms:",
  Math.round(performance.now() - start),
);
