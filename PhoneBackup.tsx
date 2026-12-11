import { useEffect, useState } from "react";
import {
  decryptBackup,
  encryptBackup,
  maxBackupBytes,
  previewRestore,
} from "./backup";
import { phone } from "./phone";
import { download, today, type Job } from "./model";

export function PhoneBackup({
  jobs,
  persist,
  done,
}: {
  jobs: Job[];
  persist: (jobs: Job[]) => Promise<boolean>;
  done: (message: string) => void;
}) {
  const [pass, password] = useState(""),
    [again, confirm] = useState(""),
    [file, choose] = useState<File | null>(null);
  const [preview, show] = useState<ReturnType<typeof previewRestore> | null>(
      null,
    ),
    [error, fail] = useState(""),
    [busy, working] = useState(false);
  const [last, setLast] = useState(0);
  useEffect(() => {
    phone?.<number>("info")
      .then(setLast)
      .catch(() => fail("Backup status unavailable."));
  }, []);
  async function run(task: () => Promise<void>) {
    if (busy) return;
    working(true);
    fail("");
    try {
      await task();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Operation failed.");
    } finally {
      working(false);
    }
  }
  async function write(encrypted: boolean) {
    const raw = JSON.stringify({ version: 1, applications: jobs });
    if (encrypted && pass !== again)
      throw Error("The passphrases do not match.");
    const payload = encrypted ? await encryptBackup(raw, pass) : raw;
    await download(
      "applyfolio-" + today() + (encrypted ? ".encrypted" : "") + ".json",
      payload,
      "application/json",
    );
    password("");
    confirm("");
    done("Backup saved.");
  }
  async function inspect() {
    if (!file || file.size > maxBackupBytes)
      throw Error("Choose a backup smaller than 32 MiB.");
    let raw = await file.slice(0, maxBackupBytes).text();
    if (JSON.parse(raw).format === "applyfolio-encrypted")
      raw = await decryptBackup(raw, pass);
    show(previewRestore(raw, jobs));
    password("");
    confirm("");
  }
  return (
    <fieldset className="backupFields" disabled={busy}>
      <p>
        Clearing app data or uninstalling removes local jobs. Save a portable
        backup and keep its passphrase separately.
      </p>
      <small>
        Last successful backup:{" "}
        {last ? new Date(last).toLocaleString() : "None yet"}
      </small>
      <label>
        Backup passphrase
        <input
          type="password"
          autoComplete="off"
          value={pass}
          onChange={(e) => password(e.target.value)}
        />
      </label>
      <label>
        Confirm passphrase for export
        <input
          type="password"
          autoComplete="off"
          value={again}
          onChange={(e) => confirm(e.target.value)}
        />
      </label>
      <button className="primary" onClick={() => run(() => write(true))}>
        Save encrypted backup
      </button>
      <details>
        <summary>Desktop-compatible JSON</summary>
        <p>
          This file contains readable notes and recruiter details. Anyone with
          the file can read it.
        </p>
        <button onClick={() => run(() => write(false))}>
          Export readable JSON
        </button>
      </details>
      <label>
        Restore from backup
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            choose(e.target.files?.[0] || null);
            show(null);
            fail("");
          }}
        />
      </label>
      {file && <button onClick={() => run(inspect)}>Preview restore</button>}
      {preview && (
        <>
          <p>
            {preview.added.length} new · {preview.existing} existing ·{" "}
            {preview.invalid} invalid. Existing IDs are preserved.
          </p>
          <button
            disabled={!!preview.invalid || !preview.added.length}
            onClick={() =>
              run(async () => {
                const current = new Set(jobs.map((j) => j.id));
                const added = preview.added.filter((j) => !current.has(j.id));
                if (await persist([...jobs, ...added]))
                  done("Restored " + added.length + " jobs.");
                else fail("Restore failed. Reopen before retrying.");
              })
            }
          >
            Restore new jobs
          </button>
        </>
      )}
      {busy && <p role="status">Working…</p>}
      {error && <p role="alert">{error}</p>}
    </fieldset>
  );
}

