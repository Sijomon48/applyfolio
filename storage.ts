import { phone } from "./phone";
import { parseBackup, type Job } from "./model";

async function request(options?: RequestInit) {
  if (phone) {
    return options?.method === "PUT"
      ? phone<{ revision: number }>("write", JSON.parse(String(options.body)))
      : phone<{ revision: number; version: number; applications: Job[] }>(
          "read",
        );
  }
  const response = await fetch("/api/jobs", { cache: "no-store", ...options });
  if (response.status === 409)
    throw Error(
      "Another tab saved changes. Reload to see the latest records before saving.",
    );
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  )
    throw Error(
      "Could not reach the local database. Restart the tracker and try again.",
    );
  return response.json();
}

export async function writeJobs(
  jobs: Job[],
  revision: number,
): Promise<number> {
  const result = await request({
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version: 1, applications: jobs, revision }),
  });
  return result.revision;
}

export async function loadJobs() {
  const snapshot = await request();
  let jobs = parseBackup(JSON.stringify(snapshot));
  let revision = Number(snapshot.revision);
  if (phone) return { jobs, revision, notice: "" };
  const key = "applyfolio.v1";
  const legacy = localStorage.getItem(key);
  let notice = "";
  if (legacy !== null) {
    let previous: Job[];
    try {
      previous = parseBackup(legacy);
    } catch {
      return {
        jobs,
        revision,
        notice:
          "Your previous browser records could not be migrated. Keep this browser’s site data until you recover those records.",
      };
    }
    const merged = new Map(jobs.map((j) => [j.id, j]));
    for (const job of previous)
      if (!merged.has(job.id)) merged.set(job.id, job);
    if (merged.size !== jobs.length) {
      jobs = [...merged.values()];
      revision = await writeJobs(jobs, revision);
    }
    // Only retire the old copy after SQLite has acknowledged the migration.
    if (localStorage.getItem(key) === legacy) localStorage.removeItem(key);
    notice = "Your browser records are now saved in the local database.";
  }
  return { jobs, revision, notice };
}
