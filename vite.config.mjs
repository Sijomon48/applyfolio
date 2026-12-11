import { defineConfig } from "vite";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseBackup } from "./model.ts";

function attachStore(server) {
  const dir = join(server.config.root, "data");
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, "jobs.sqlite"));
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, record TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL);
    INSERT OR IGNORE INTO metadata VALUES (1, 0);`);
  server.httpServer?.once("close", () => db.close());
  const revision = db.prepare("SELECT revision FROM metadata WHERE id=1");
  const insert = db.prepare("INSERT INTO jobs VALUES (?, ?)");
  server.middlewares.use("/api/jobs", async (req, res) => {
    function reply(status, body) {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(body));
    }
    try {
      const address = req.socket.remoteAddress;
      const host = req.headers.host;
      if (
        !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address) ||
        !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host || "") ||
        (req.headers.origin && new URL(req.headers.origin).host !== host)
      ) {
        return reply(403, { error: "Local access only." });
      }
      if (req.method === "GET") {
        db.exec("BEGIN");
        try {
          const snapshot = {
            version: 1,
            revision: revision.get().revision,
            applications: db
              .prepare("SELECT record FROM jobs ORDER BY rowid")
              .all()
              .map((row) => JSON.parse(row.record)),
          };
          db.exec("COMMIT");
          return reply(200, snapshot);
        } catch (err) {
          db.exec("ROLLBACK");
          throw err;
        }
      }
      if (req.method !== "PUT")
        return reply(405, { error: "Unsupported method." });
      if (req.headers["content-type"] !== "application/json")
        return reply(415, { error: "JSON required." });
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      let jobs, base;
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        jobs = parseBackup(raw);
        base = JSON.parse(raw).revision;
        if (
          !Number.isSafeInteger(base) ||
          new Set(jobs.map((j) => j.id)).size !== jobs.length
        )
          throw Error();
      } catch {
        return reply(400, { error: "Invalid job records." });
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        if (base !== revision.get().revision) {
          db.exec("ROLLBACK");
          return reply(409, {
            error: "Another tab saved changes. Reload before editing again.",
          });
        }
        db.exec("DELETE FROM jobs");
        for (const job of jobs) insert.run(job.id, JSON.stringify(job));
        db.exec("UPDATE metadata SET revision=revision+1 WHERE id=1; COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      reply(200, { revision: base + 1 });
    } catch {
      reply(500, { error: "The local database could not be accessed." });
    }
  });
}

export default defineConfig({
  server: {
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/data/**"] },
  },
  plugins: [
    {
      name: "local-job-database",
      configureServer: attachStore,
      configurePreviewServer: attachStore,
    },
  ],
});
