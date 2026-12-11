import { parseBackup, type Job } from "./model";
export const maxBackupBytes = 32 * 1024 * 1024;
const rounds = 600000;
const enc = new TextEncoder();
function b64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
function bytes(text: string) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
const header =
  "Applyfolio portable backup v1 / PBKDF2-SHA256-600000 / AES-256-GCM";
export async function encryptBackup(raw: string, password: string) {
  if (password.length < 12)
    throw Error("Use a passphrase with at least 12 characters.");
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: enc.encode(header) },
    await key(password, salt),
    enc.encode(raw),
  );
  const result = JSON.stringify({
    format: "applyfolio-encrypted",
    version: 1,
    kdf: "PBKDF2-SHA256",
    rounds,
    cipher: "AES-256-GCM",
    salt: b64(salt),
    iv: b64(iv),
    data: b64(new Uint8Array(cipher)),
  });
  if (result.length > maxBackupBytes)
    throw Error("Backup exceeds the supported 32 MiB size.");
  return result;
}
export async function decryptBackup(raw: string, password: string) {
  const box = JSON.parse(raw);
  if (
    box.format !== "applyfolio-encrypted" ||
    box.version !== 1 ||
    box.rounds !== rounds ||
    box.kdf !== "PBKDF2-SHA256" ||
    box.cipher !== "AES-256-GCM" ||
    raw.length > maxBackupBytes
  )
    throw Error("Unsupported encrypted backup.");
  try {
    const salt = bytes(box.salt),
      iv = bytes(box.iv);
    if (salt.length !== 16 || iv.length !== 12) throw Error();
    return new TextDecoder("utf-8", { fatal: true }).decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: enc.encode(header) },
        await key(password, salt),
        bytes(box.data),
      ),
    );
  } catch {
    throw Error(
      "Incorrect passphrase or damaged backup. No jobs were imported.",
    );
  }
}
export function previewRestore(raw: string, jobs: Job[]) {
  const backup = JSON.parse(raw);
  if (backup.version !== 1 || !Array.isArray(backup.applications))
    throw Error("Unsupported backup file.");
  const ids = new Set(jobs.map((j) => j.id));
  const added: Job[] = [];
  let existing = 0,
    invalid = 0;
  for (const item of backup.applications) {
    try {
      const [job] = parseBackup(
        JSON.stringify({ version: 1, applications: [item] }),
      );
      if (ids.has(job.id)) existing++;
      else {
        ids.add(job.id);
        added.push(job);
      }
    } catch {
      invalid++;
    }
  }
  return { added, existing, invalid };
}
