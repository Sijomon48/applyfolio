import { phone } from "./phone";
export const stages = [
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Rejected",
] as const;
export const jobStages = ["To apply", ...stages] as const;
export type Stage = (typeof jobStages)[number];
export const today = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export const dateText = (s: string) =>
  new Date(s + "T12:00:00").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
export type Interview = {
  id: string;
  title: string;
  time: string;
  zone: string;
  instant: string;
};
export type Job = {
  id: string;
  company: string;
  role: string;
  applied: string;
  url: string;
  country: string;
  city: string;
  arrangement: string;
  sponsorship: string;
  source: string;
  contact: string;
  notes: string;
  follow: string;
  stage: Stage;
  archived: boolean;
  history: { stage: Stage; date: string; correction?: true }[];
  interviews: Interview[];
};
export const fresh = (): Job => ({
  id: crypto.randomUUID(),
  company: "",
  role: "",
  applied: "",
  url: "",
  country: "",
  city: "",
  arrangement: "",
  sponsorship: "",
  source: "",
  contact: "",
  notes: "",
  follow: "",
  stage: "To apply",
  archived: false,
  history: [],
  interviews: [],
});
export const reached = (j: Job, s: Stage) =>
  j.stage === s ||
  j.history.some((h) => h.stage === s) ||
  (s === "Interview" && j.interviews.length > 0);
export function zoneInstant(time: string, zone: string) {
  const desired = Date.parse(time + "Z");
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  let guess = desired;
  for (let i = 0; i < 4; i++) {
    const local = fmt.format(new Date(guess)).replace(" ", "T");
    const diff = desired - Date.parse(local + "Z");
    if (diff === 0) return new Date(guess).toISOString();
    guess += diff;
  }
  throw new Error("This local time does not exist in that time zone.");
}
export function parseBackup(raw: string): Job[] {
  const value = JSON.parse(raw);
  if (value.version !== 1 || !Array.isArray(value.applications))
    throw Error("Choose a valid Applyfolio JSON backup.");
  const validDate = (d: unknown) =>
    typeof d === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    today(new Date(d + "T12:00:00")) === d;
  for (const j of value.applications) {
    if (
      !j ||
      Object.keys(fresh())
        .filter((k) => !["archived", "history", "interviews"].includes(k))
        .some((k) => typeof j[k] !== "string") ||
      !j.id ||
      !j.company.trim() ||
      !j.role.trim() ||
      (j.stage === "To apply"
        ? j.applied !== "" || j.follow !== ""
        : !validDate(j.applied)) ||
      (j.follow && !validDate(j.follow)) ||
      typeof j.archived !== "boolean" ||
      !jobStages.includes(j.stage) ||
      !Array.isArray(j.history) ||
      !Array.isArray(j.interviews) ||
      !j.history.every(
        (h: Job["history"][number]) =>
          h &&
          jobStages.includes(h.stage) &&
          (h.correction === undefined ||
            (h.correction === true && h.stage === "To apply")) &&
          Number.isFinite(Date.parse(h.date)),
      ) ||
      !j.interviews.every(
        (x: Interview) =>
          x &&
          ["id", "title", "time", "zone", "instant"].every(
            (k) => typeof x[k as keyof Interview] === "string",
          ) &&
          Number.isFinite(Date.parse(x.instant)) &&
          new Intl.DateTimeFormat("en", { timeZone: x.zone }),
      )
    )
      throw Error("The backup contains an invalid application.");
  }
  return value.applications;
}
export function download(name: string, data: string, type: string) {
  if (phone)
    return phone<boolean>("export", { name, contents: data, mime: type });
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safePostingLink(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      ["https:", "http:"].includes(url.protocol) &&
      !!url.hostname &&
      !url.username &&
      !url.password &&
      !/[\u0000-\u0020\\]/.test(value)
    );
  } catch {
    return false;
  }
}
