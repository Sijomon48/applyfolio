const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "applyfolio-desktop-"));
  fs.cpSync("dist", path.join(dir, "dist"), { recursive: true });
  const { preview } = await import("vite");
  const server = await preview({
    root: dir,
    configFile: path.resolve("vite.config.mjs"),
    preview: { port: 0, host: "127.0.0.1" },
  });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const url = "http://127.0.0.1:" + server.httpServer.address().port;
    const button = (name, root = page) =>
      root.getByRole("button", { name, exact: true });
    const data = async () =>
      await (await page.request.get(url + "/api/jobs")).json();
    await page.goto(url);
    await button("Add application").click();
    await page.getByLabel("Company *").fill("Synthetic QA");
    await page.getByLabel("Role *").fill("Integration Developer");
    await page.getByText("Additional details").click();
    await page.getByLabel("Country", { exact: true }).fill("India");
    await page.getByLabel("Source", { exact: true }).fill("Referral");
    await page.getByLabel("Notes").fill("Untrusted <b>literal</b>");
    await button("Save application").click();
    const priority = page.getByRole("region", {
      name: "To apply · Priority 1",
    });
    await priority.getByText("Synthetic QA").waitFor();
    const first = (await data()).applications[0];
    await button("Mark as applied", priority).click();
    await button("Confirm submission").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await button("Applications").click();
    await page.getByLabel("Search applications").fill("literal");
    await page.getByLabel("country", { exact: true }).selectOption("India");
    await page.getByLabel("source", { exact: true }).selectOption("Referral");
    await button("Synthetic QA").click();
    await button("Edit application").click();
    await page.getByLabel("Notes").fill("Edited literal note");
    await button("Save application").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    for (const stage of ["Screening", "Interview"]) {
      await page.getByLabel("Stage", { exact: true }).selectOption(stage);
      await page.waitForFunction(
        (s) => document.querySelector('[aria-label="Stage"]').value === s,
        stage,
      );
    }
    await button("Schedule interview").click();
    await page.getByLabel("Date and time").fill("2030-06-10T14:00");
    await page.getByLabel("Time zone").fill("Asia/Kolkata");
    await button("Schedule interview", page.getByRole("dialog")).click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    for (const stage of ["Offer", "Rejected", "Applied"]) {
      await page.getByLabel("Stage", { exact: true }).selectOption(stage);
      await page.waitForFunction(
        (s) => document.querySelector('[aria-label="Stage"]').value === s,
        stage,
      );
    }
    await button("Schedule follow-up").click();
    const day = await page.evaluate(() =>
      new Date().toLocaleDateString("sv-SE"),
    );
    await page.getByLabel("Next follow-up").fill(day);
    await button("Save follow-up").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await button("Back to applications").click();
    assert.equal(
      await page.getByLabel("country", { exact: true }).inputValue(),
      "India",
    );
    assert.equal(
      await page.getByLabel("Search applications").inputValue(),
      "literal",
    );
    await button("Dashboard").click();
    const due = page.locator("section.focus.gold");
    await button("Synthetic QA", due).waitFor();
    await button("Reschedule", due).click();
    await page.getByLabel("Next follow-up").fill("2000-01-01");
    await button("Save follow-up").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await button("Complete", page.locator(".focus.rust")).click();
    await page.getByText("No overdue follow-ups").waitFor();
    assert.deepEqual(await page.locator(".metric strong").allTextContents(), [
      "1",
      "1",
      "1",
      "1",
    ]);
    await button("Applications").click();
    await button("Synthetic QA").click();
    await button("Move back to To apply").click();
    await page.getByText("Submission corrected", { exact: false }).waitFor();
    await button("Archive application").click();
    await button("Archive").click();
    await button("Synthetic QA").click();
    await button("Unarchive application").click();
    await button("Dashboard").click();
    await button("Mark as applied", priority).click();
    await button("Confirm submission").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.reload();
    await page
      .getByRole("heading", { name: "Application dashboard" })
      .waitFor();
    const saved = await data();
    assert.equal(saved.applications.length, 1);
    assert.equal(saved.applications[0].id, first.id);
    assert.equal(saved.applications[0].interviews.length, 1);
    assert.equal(
      (
        await page.request.put(url + "/api/jobs", {
          data: { ...saved, revision: saved.revision - 1, applications: [] },
        })
      ).status(),
      409,
    );
    await button("Data & backup").click();
    await page
      .locator("input[type=file]")
      .setInputFiles({
        name: "qa.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(saved)),
      });
    await page.getByText("Restore complete. 0 applications added.").waitFor();
    await button("Applications").click();
    await button("Synthetic QA").click();
    await button("Delete job").click();
    const d = page.getByRole("dialog");
    assert(
      await button("Cancel", d).evaluate((el) => el === document.activeElement),
    );
    await button("Cancel", d).click();
    assert.deepEqual((await data()).applications, saved.applications);
    await button("Delete job").click();
    await button("Delete job", d).click();
    await d.waitFor({ state: "hidden" });
    assert.equal((await data()).applications.length, 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS isolated Windows/SQLite React UI: creation, editing, stages, interviews, follow-ups, filters, counts, archive/unarchive, correction, cancel/delete, stale saves, restore and refresh.",
    );
  } finally {
    await browser.close();
    await server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
