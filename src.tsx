import { PhoneBackup } from "./PhoneBackup";
import { phone } from "./phone";
import {
  useState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BriefcaseBusiness,
  LayoutDashboard,
  Layers,
  Archive,
  Trash2,
  HardDrive,
  Plus,
  CalendarDays,
  Clock3,
  MessagesSquare,
  ArrowUpRight,
  FolderOpen,
  Activity,
  Trophy,
  ChartNoAxesCombined,
  ChevronRight,
  X,
  Download,
  Upload,
  Search,
  ListFilter,
  ArrowLeft,
  Pencil,
  CalendarCheck,
  Menu,
  PanelLeft,
  Inbox,
} from "lucide-react";
import {
  today,
  dateText,
  stages,
  jobStages,
  safePostingLink,
  fresh,
  reached,
  zoneInstant,
  parseBackup,
  download,
  type Job,
  type Stage,
} from "./model";
import "./style.css";
import { loadJobs, writeJobs } from "./storage";
const colors = ["#bb704e", "#d4a75e", "#808d73", "#648989", "#b79a99"];
const metrics = [
  "Total applications",
  "Active applications",
  "Interviews reached",
  "Offers received",
];
const metricIcons = [FolderOpen, Activity, MessagesSquare, Trophy];
const metricMatch = (j: Job, i: number) =>
  !j.archived &&
  j.stage !== "To apply" &&
  (i === 0 ||
    (i === 1 && !["Offer", "Rejected"].includes(j.stage)) ||
    (i === 2 && reached(j, "Interview")) ||
    (i === 3 && reached(j, "Offer")));
const defaults = {
  search: "",
  stage: "",
  country: "",
  source: "",
  due: "",
  metric: -1,
};
function Dialog({
  title,
  children,
  close,
  initialFocus,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  initialFocus?: React.RefObject<HTMLButtonElement | null>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    initialFocus?.current?.focus();
  }, [initialFocus]);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="dialogHead">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X size={19} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Editor({
  job,
  isNew,
  save,
  close,
}: {
  job: Job;
  isNew: boolean;
  save: (j: Job) => void;
  close: () => void;
}) {
  const [j, set] = useState(job);
  function discard() {
    if (
      JSON.stringify(j) === JSON.stringify(job) ||
      window.confirm("Discard your unsaved changes?")
    )
      close();
  }
  function field(
    k: keyof Job,
    label: string,
    type = "text",
    options?: string[],
  ) {
    const props = {
      value: String(j[k]),
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => set({ ...j, [k]: e.target.value }),
    };
    return (
      <label key={k}>
        {label}
        {["company", "role", "applied"].includes(k) && " *"}
        {options ? (
          <select {...props}>
            <option value="">Select…</option>
            {options.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        ) : k === "notes" ? (
          <textarea {...props} />
        ) : (
          <input
            type={type}
            required={["company", "role", "applied"].includes(k)}
            pattern={["company", "role"].includes(k) ? ".*\\S.*" : undefined}
            {...props}
          />
        )}
      </label>
    );
  }
  return (
    <Dialog
      title={isNew ? "Add application" : "Edit application"}
      close={discard}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save({
            ...j,
            company: j.company.trim(),
            role: j.role.trim(),
            history: j.history.length
              ? j.history
              : [{ stage: j.stage, date: new Date().toISOString() }],
          });
        }}
      >
        {isNew && (
          <fieldset className="submissionChoice">
            <legend>Application status</legend>
            {(["To apply", "Applied"] as const).map((stage) => (
              <label key={stage}>
                <input
                  type="radio"
                  name="status"
                  checked={j.stage === stage}
                  onChange={() =>
                    set({
                      ...j,
                      stage,
                      applied: stage === "Applied" ? today() : "",
                      follow: "",
                    })
                  }
                />
                {stage === "Applied" ? "Already applied" : stage}
              </label>
            ))}
          </fieldset>
        )}
        <div className="fields">
          {field("company", "Company")}
          {field("role", "Role")}
          {j.stage !== "To apply" && field("applied", "Applied date", "date")}
          {j.stage !== "To apply" && field("follow", "Next follow-up", "date")}
        </div>
        <details open={job.history.length > 0}>
          <summary>Additional details</summary>
          <div className="fields">
            {field("url", "Job URL", "url")}
            {field("source", "Source")}
            {field("country", "Country")}
            {field("city", "City")}
            {field("arrangement", "Work arrangement", "text", [
              "Remote",
              "Hybrid",
              "On-site",
            ])}
            {field("sponsorship", "Sponsorship", "text", [
              "Available",
              "Unavailable",
              "Unknown",
              "Not required",
            ])}
            {field("contact", "Recruiter contact")}
            {field("notes", "Notes")}
          </div>
        </details>
        <footer>
          <button type="button" onClick={discard}>
            Cancel
          </button>
          <button className="primary">Save application</button>
        </footer>
      </form>
    </Dialog>
  );
}
function InterviewForm({
  job,
  save,
  close,
}: {
  job: Job;
  save: (j: Job) => void;
  close: () => void;
}) {
  const [err, error] = useState("");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget),
      title = String(f.get("title")),
      time = String(f.get("time")),
      zone = String(f.get("zone"));
    try {
      const instant = zoneInstant(time, zone);
      save({
        ...job,
        interviews: [
          ...job.interviews,
          { id: crypto.randomUUID(), title, time, zone, instant },
        ],
      });
    } catch {
      error("Check the time zone and choose a valid local time.");
    }
  }
  return (
    <Dialog title="Schedule interview" close={close}>
      <form onSubmit={submit}>
        <label>
          Interview name
          <input name="title" required defaultValue="Interview" />
        </label>
        <label>
          Date and time
          <input type="datetime-local" name="time" required />
        </label>
        <label>
          Time zone
          <input
            name="zone"
            list="zones"
            required
            defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone}
          />
          <datalist id="zones">
            {(
              Intl.supportedValuesOf?.("timeZone") || [
                Intl.DateTimeFormat().resolvedOptions().timeZone,
                "UTC",
              ]
            ).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </datalist>
        </label>
        {err && <p role="alert">{err}</p>}
        <footer>
          <button className="primary">Schedule interview</button>
        </footer>
      </form>
    </Dialog>
  );
}
function Charts({ jobs }: { jobs: Job[] }) {
  const [range, set] = useState("6");
  const n = Number(range);
  const months = Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - n + 1 + i);
    return {
      label: d.toLocaleDateString("en", { month: "short" }),
      count: jobs.filter((j) => j.applied.startsWith(today(d).slice(0, 7)))
        .length,
    };
  });
  const max = Math.max(4, ...months.map((m) => m.count)),
    step = Math.ceil(max / 4);
  let cumulative = 0;
  const gradient = stages
    .map((s, i) => {
      const start = cumulative;
      cumulative +=
        (jobs.filter((j) => j.stage === s).length / Math.max(1, jobs.length)) *
        100;
      return colors[i] + " " + start + "% " + cumulative + "%";
    })
    .join(",");
  return (
    <div className="charts">
      <section className="card chart">
        <div className="cardHead">
          <h3>Applications over time</h3>
          <select
            aria-label="Chart period"
            value={range}
            onChange={(e) => set(e.target.value)}
          >
            <option value="6">Last 6 months</option>
            <option value="3">Last 3 months</option>
            <option value="12">Last 12 months</option>
          </select>
        </div>
        <div className="plot">
          {[4, 3, 2, 1, 0].map((k) => (
            <div className="gridline" key={k}>
              <span>{k * step}</span>
              <i />
            </div>
          ))}
          <div className="bars">
            {months.map((m, i) => (
              <div key={i} title={m.label + ": " + m.count}>
                <i style={{ height: (m.count / (4 * step)) * 100 + "%" }} />
                <small>{m.label}</small>
              </div>
            ))}
          </div>
          {!months.some((m) => m.count) && (
            <div className="plotMessage">
              <ChartNoAxesCombined size={21} />
              <b>No activity yet</b>
              <small>Applications in this period will appear here.</small>
            </div>
          )}
        </div>
      </section>
      <section className="card chart">
        <h3>Stage breakdown</h3>
        <div className="breakdown">
          <div
            className="donut"
            style={{
              background: jobs.length
                ? "conic-gradient(" + gradient + ")"
                : undefined,
            }}
          >
            <div>
              <strong>{jobs.length}</strong>
              <small>Total</small>
            </div>
          </div>
          <div className="legend">
            {stages.map((s, i) => (
              <div key={s}>
                <i style={{ background: colors[i] }} />
                {s}
                <b>{jobs.filter((j) => j.stage === s).length}</b>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
function App() {
  const [rowLimit, moreRows] = useState(50),
    [priorityLimit, morePending] = useState(50);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [ready, setReady] = useState(false);
  const revision = useRef(0);
  const writing = useRef(false);
  const [msg, message] = useState(""),
    [page, pageTo] = useState("Dashboard"),
    [mobile, setMobile] = useState(false),
    [id, select] = useState(""),
    [editor, edit] = useState<Job | null>(null),
    [modal, setModal] = useState(""),
    [followJob, reschedule] = useState<Job | null>(null),
    [submissionId, confirmSubmission] = useState(""),
    [filters, filter] = useState(defaults),
    [now, tick] = useState(new Date());
  const restore = useRef<HTMLInputElement>(null);
  const cancelDelete = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const i = setInterval(() => tick(new Date()), 30000);
    return () => clearInterval(i);
  }, []);
  useEffect(() => {
    let mounted = true;
    loadJobs()
      .then((snapshot) => {
        if (!mounted) return;
        revision.current = snapshot.revision;
        setJobs(snapshot.jobs);
        message(snapshot.notice);
        setReady(true);
      })
      .catch((err) => {
        if (mounted) message(err.message || "Unable to load the database.");
      });
    return () => {
      mounted = false;
    };
  }, []);
  async function persist(next: Job[]) {
    if (!ready || writing.current) return false;
    writing.current = true;
    try {
      revision.current = await writeJobs(next, revision.current);
      setJobs(next);
      return true;
    } catch (err) {
      message(
        err instanceof Error
          ? err.message
          : "Unable to save to the local database.",
      );
      return false;
    } finally {
      writing.current = false;
    }
  }
  async function save(j: Job) {
    if (
      await persist(
        jobs.some((x) => x.id === j.id)
          ? jobs.map((x) => (x.id === j.id ? j : x))
          : [j, ...jobs],
      )
    ) {
      edit(null);
      setModal("");
      reschedule(null);
      confirmSubmission("");
      message("Application saved.");
      return true;
    }
    return false;
  }
  function moveBackToApply(job: Job) {
    save({
      ...job,
      stage: "To apply",
      archived: false,
      applied: "",
      follow: "",
      history: [
        ...job.history,
        { stage: "To apply", date: new Date().toISOString(), correction: true },
      ],
    });
  }
  function navigate(p: string) {
    pageTo(p);
    select("");
    setMobile(false);
  }
  useEffect(() => {
    window.applyfolioBack = () => {
      const dialog = document.querySelector("dialog[open]");
      if (dialog) {
        dialog
          .querySelector<HTMLButtonElement>('[aria-label="Close"]')
          ?.click();
        return true;
      }
      if (mobile) {
        setMobile(false);
        return true;
      }
      if (id) {
        select("");
        return true;
      }
      if (page !== "Dashboard") {
        navigate("Dashboard");
        return true;
      }
      return false;
    };
    return () => {
      delete window.applyfolioBack;
    };
  }, [mobile, id, page]);
  const job = jobs.find((j) => j.id === id),
    active = jobs.filter((j) => !j.archived),
    submitted = active.filter((j) => j.stage !== "To apply"),
    priority = active
      .filter((j) => j.stage === "To apply")
      .sort(
        (a, b) =>
          (Date.parse(b.history[0]?.date) || 0) -
          (Date.parse(a.history[0]?.date) || 0),
      ),
    submission = priority.find((j) => j.id === submissionId),
    day = today(now);
  const dueMatch = (j: Job, d: string) =>
    !d ||
    (j.stage !== "To apply" &&
      !!j.follow &&
      (d === "Overdue"
        ? j.follow < day
        : d === "Today"
          ? j.follow === day
          : j.follow > day));
  const pool = page === "Archive" ? jobs.filter((j) => j.archived) : active;
  const results = pool.filter(
    (j) =>
      (filters.metric < 0 || metricMatch(j, filters.metric)) &&
      (!filters.stage || j.stage === filters.stage) &&
      (!filters.country || j.country === filters.country) &&
      (!filters.source || j.source === filters.source) &&
      dueMatch(j, filters.due) &&
      [j.company, j.role, j.notes]
        .join(" ")
        .toLowerCase()
        .includes(filters.search.toLowerCase()),
  );
  async function csv() {
    if (
      phone &&
      !window.confirm(
        "CSV contains readable job and contact details. Export filtered results?",
      )
    )
      return;
    const keys = [
      "company",
      "role",
      "applied",
      "stage",
      "country",
      "city",
      "arrangement",
      "sponsorship",
      "url",
      "source",
      "contact",
      "notes",
      "follow",
    ] as const;
    const escape = (v: string) =>
      '"' +
      (/^(?:[\t\r\n]|\s*[=+@\-])/.test(v) ? "'" : "") +
      v.replace(/"/g, '""') +
      '"';
    await download(
      "applications.csv",
      "\uFEFF" +
        [
          keys.join(","),
          ...results.map((j) => keys.map((k) => escape(j[k])).join(",")),
        ].join("\r\n"),
      "text/csv",
    );
  }
  const interviewList = submitted
    .flatMap((j) =>
      j.interviews
        .filter((x) => Date.parse(x.instant) >= now.getTime())
        .map((x) => ({
          j,
          instant: x.instant,
          sub: x.title + " · " + x.time.replace("T", " ") + " " + x.zone,
        })),
    )
    .sort((a, b) => Date.parse(a.instant) - Date.parse(b.instant));
  const focus = [
    {
      title: "Overdue follow-ups",
      empty: "No overdue follow-ups",
      sub: "You’re all caught up.",
      icon: Clock3,
      cls: "rust",
      items: active
        .filter((j) => dueMatch(j, "Overdue"))
        .sort((a, b) => a.follow.localeCompare(b.follow))
        .map((j) => ({ j, sub: dateText(j.follow) })),
    },
    {
      title: "Due today",
      empty: "Nothing due today",
      sub: "Your follow-ups will appear here.",
      icon: CalendarCheck,
      cls: "gold",
      items: active
        .filter((j) => dueMatch(j, "Today"))
        .map((j) => ({ j, sub: j.role })),
    },
    {
      title: "Upcoming interviews",
      empty: "No interviews scheduled",
      sub: "Scheduled interviews will appear here.",
      icon: MessagesSquare,
      cls: "olive",
      items: interviewList,
    },
  ];
  if (!ready)
    return (
      <main className="content">
        <h1>Applyfolio</h1>
        <p role="status">{msg || "Opening the local database…"}</p>
        {msg && <button onClick={() => location.reload()}>Retry</button>}
      </main>
    );
  const navi = [
    ["Dashboard", LayoutDashboard],
    ["Applications", Layers],
    ["Archive", Archive],
  ] as const;
  function table(rows: Job[]) {
    return rows.length ? (
      <div className="tableWrap">
        <table>
          <thead>
            <tr>
              <th>Company / role</th>
              <th>Stage</th>
              <th>Country</th>
              <th>Applied</th>
              <th>Follow-up</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(phone ? rows.slice(0, rowLimit) : rows).map((j) => (
              <tr key={j.id} onClick={() => select(j.id)}>
                <td>
                  <button className="recordLink" onClick={() => select(j.id)}>
                    {j.company}
                  </button>
                  <small>{j.role}</small>
                </td>
                <td>
                  <span
                    className="badge"
                    style={{
                      borderLeftColor:
                        j.stage === "To apply"
                          ? "#77855f"
                          : colors[stages.indexOf(j.stage)],
                    }}
                  >
                    {j.stage}
                  </span>
                </td>
                <td>{j.country || "—"}</td>
                <td>{j.applied ? dateText(j.applied) : "—"}</td>
                <td>{j.follow ? dateText(j.follow) : "—"}</td>
                <td>
                  <ChevronRight size={15} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {phone && rows.length > rowLimit && (
          <button onClick={() => moreRows((n) => n + 50)}>
            Show more jobs
          </button>
        )}
      </div>
    ) : (
      <div className="tableEmpty">
        <Inbox />
        <b>
          {page === "Archive"
            ? "No archived applications"
            : active.length
              ? "No matching applications"
              : "No applications yet"}
        </b>
        <small>
          {page === "Archive"
            ? "Archived records will appear here."
            : active.length
              ? "Try adjusting your search or filters."
              : "Add your first application to start tracking your search."}
        </small>
      </div>
    );
  }
  return (
    <>
      <aside className={mobile ? "opened" : ""}>
        <div className="brand">
          <span>
            <BriefcaseBusiness size={23} />
          </span>
          Applyfolio
        </div>
        <div className="navblock">
          <div className="overline">Workspace</div>
          {navi.map(([p, Icon]) => (
            <button
              key={p}
              className={p === page ? "nav selected" : "nav"}
              onClick={() => {
                if (p !== page) filter(defaults);
                navigate(p);
              }}
            >
              <Icon size={18} />
              {p}
            </button>
          ))}
        </div>
        <div className="navblock tools">
          {phone && (
            <button
              className="nav"
              onClick={() => {
                setMobile(false);
                phone?.("settings").catch((e) => message(e.message));
              }}
            >
              Privacy &amp; reminders
            </button>
          )}
          <div className="overline">Tools</div>
          <button
            className="nav"
            onClick={() => {
              setModal("data");
              setMobile(false);
            }}
          >
            <HardDrive size={18} />
            Data & backup
          </button>
        </div>
        <div className="profile">
          <span>GW</span>
          <div>
            <b>Personal workspace</b>
            <small>Guidewire Developer</small>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <main>
        <header>
          <div>
            <button
              className="mobileMenu"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </button>
            <PanelLeft size={16} className="panelIcon" />
            <span>Workspace</span>
            <ChevronRight size={13} />
            <b>{page}</b>
          </div>
          <div className="local">
            <i />
            Local workspace
          </div>
        </header>
        <div className="content">
          {job ? (
            <>
              <button className="textButton" onClick={() => select("")}>
                <ArrowLeft size={16} />
                Back to {page.toLowerCase()}
              </button>
              <div className="title">
                <div>
                  <h1>{job.company}</h1>
                  <p>{job.role}</p>
                </div>
                <button onClick={() => edit(job)}>
                  <Pencil size={16} />
                  Edit application
                </button>
              </div>
              <section className="card detail">
                <h3>Application details</h3>
                <div className="fields">
                  {job.stage === "To apply" ? (
                    <div>
                      <small>Stage</small>
                      <p>To apply</p>
                      {!job.archived && (
                        <button onClick={() => confirmSubmission(job.id)}>
                          Mark as applied
                        </button>
                      )}
                    </div>
                  ) : (
                    <label>
                      Stage
                      <select
                        aria-label="Stage"
                        value={job.stage}
                        onChange={(e) => {
                          const stage = e.target.value as Stage;
                          if (stage === "To apply") {
                            moveBackToApply(job);
                            return;
                          }
                          save({
                            ...job,
                            stage,
                            history: [
                              ...job.history,
                              { stage, date: new Date().toISOString() },
                            ],
                          });
                        }}
                      >
                        {jobStages.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {Object.entries({
                    ...(job.stage === "To apply"
                      ? {}
                      : { "Applied date": dateText(job.applied) }),
                    Country: job.country,
                    City: job.city,
                    "Work arrangement": job.arrangement,
                    Sponsorship: job.sponsorship,
                    Source: job.source,
                    "Recruiter contact": job.contact,
                    "Job URL": job.url,
                    Notes: job.notes,
                  }).map(([k, v]) => (
                    <div key={k}>
                      <small>{k}</small>
                      {k === "Job URL" && v && safePostingLink(v) ? (
                        <a href={v} target="_blank" rel="noreferrer">
                          {v}
                        </a>
                      ) : (
                        <p>{v || "—"}</p>
                      )}
                    </div>
                  ))}
                </div>
                {job.stage === "Applied" && (
                  <button
                    className="correctionAction"
                    onClick={() => moveBackToApply(job)}
                  >
                    Move back to To apply
                  </button>
                )}
              </section>
              {job.stage !== "To apply" && (
                <>
                  <section className="card detail">
                    <h3>Follow-up</h3>
                    <p>
                      {job.follow
                        ? dateText(job.follow)
                        : "No follow-up scheduled."}
                    </p>
                    <div className="actions">
                      <button onClick={() => reschedule(job)}>
                        {job.follow ? "Reschedule" : "Schedule follow-up"}
                      </button>
                      {job.follow && (
                        <>
                          <button onClick={() => save({ ...job, follow: "" })}>
                            Complete follow-up
                          </button>
                          <button onClick={() => save({ ...job, follow: "" })}>
                            Remove follow-up
                          </button>
                        </>
                      )}
                    </div>
                  </section>
                  <section className="card detail">
                    <div className="cardHead">
                      <h3>Interviews</h3>
                      <button onClick={() => setModal("interview")}>
                        <Plus size={15} />
                        Schedule interview
                      </button>
                    </div>
                    {job.interviews.length ? (
                      job.interviews.map((x) => (
                        <p key={x.id}>
                          <b>{x.title}</b> · {x.time.replace("T", " ")} (
                          {x.zone})
                        </p>
                      ))
                    ) : (
                      <p>No interviews scheduled.</p>
                    )}
                  </section>
                </>
              )}
              <section className="card detail">
                <h3>Stage timeline</h3>
                {job.history
                  .slice()
                  .reverse()
                  .map((h, i) => (
                    <p key={i}>
                      {h.correction
                        ? "Submission corrected · Moved back to To apply"
                        : h.stage}{" "}
                      · {new Date(h.date).toLocaleString()}
                    </p>
                  ))}
              </section>
              <div className="jobActions">
                <button
                  onClick={async () => {
                    if (await save({ ...job, archived: !job.archived }))
                      select("");
                  }}
                >
                  <Archive size={16} />
                  {job.archived ? "Unarchive" : "Archive"} application
                </button>
                <button
                  className="deleteAction"
                  onClick={() => setModal("delete")}
                >
                  <Trash2 size={16} />
                  Delete job
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="title">
                <div>
                  {page === "Dashboard" && (
                    <div className="date">
                      <CalendarDays size={14} />
                      {now.toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </div>
                  )}
                  <h1>
                    {page === "Dashboard" ? "Application dashboard" : page}
                  </h1>
                  <p>
                    {page === "Dashboard"
                      ? "A daily overview of your job search."
                      : page === "Applications"
                        ? "Manage and track your job applications."
                        : "Review your archived applications."}
                  </p>
                </div>
                {page !== "Archive" && (
                  <button className="primary" onClick={() => edit(fresh())}>
                    <Plus size={17} />
                    Add application
                  </button>
                )}
              </div>
              {page === "Dashboard" ? (
                <>
                  <div className="sectionHead">
                    <span className="lineIcon">
                      <ListFilter size={18} />
                    </span>
                    <h2>Today’s focus</h2>
                    <i />
                  </div>
                  <section
                    className="card focus olive priority"
                    aria-label="To apply · Priority 1"
                  >
                    <div className="focusHead">
                      <span className="iconTile">
                        <BriefcaseBusiness size={18} />
                      </span>
                      <h3>To apply · Priority 1</h3>
                      <span className="count">{priority.length}</span>
                    </div>
                    {priority.length ? (
                      (phone ? priority.slice(0, priorityLimit) : priority).map(
                        (j) => (
                          <div key={j.id} className="priorityRow">
                            <div>
                              <button
                                className="recordLink"
                                onClick={() => select(j.id)}
                              >
                                {j.company}
                              </button>
                              <small>{j.role}</small>
                            </div>
                            {safePostingLink(j.url) && (
                              <a href={j.url} target="_blank" rel="noreferrer">
                                View posting
                              </a>
                            )}
                            <button onClick={() => confirmSubmission(j.id)}>
                              Mark as applied
                            </button>
                          </div>
                        ),
                      )
                    ) : (
                      <div className="focusEmpty">
                        <small>
                          Jobs saved as “To apply” will appear here.
                        </small>
                      </div>
                    )}
                    {phone && priority.length > priorityLimit && (
                      <button onClick={() => morePending((n) => n + 50)}>
                        Show more pending jobs
                      </button>
                    )}
                  </section>
                  <div className="focusGrid">
                    {focus.map((f, i) => (
                      <section className={"card focus " + f.cls} key={f.title}>
                        <div className="focusHead">
                          <span className="iconTile">
                            <f.icon size={18} />
                          </span>
                          <h3>{f.title}</h3>
                          <span className="count">{f.items.length}</span>
                        </div>
                        {f.items.length ? (
                          <div className="focusRows">
                            {f.items.map(({ j, sub }, k) => (
                              <div key={j.id + k}>
                                <button
                                  className="recordLink"
                                  onClick={() => select(j.id)}
                                >
                                  {j.company}
                                </button>
                                <small>{sub}</small>
                                {i < 2 && (
                                  <div className="actions">
                                    <button
                                      onClick={() => save({ ...j, follow: "" })}
                                    >
                                      Complete
                                    </button>
                                    <button onClick={() => reschedule(j)}>
                                      Reschedule
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="focusEmpty">
                            <b>{f.empty}</b>
                            <small>{f.sub}</small>
                          </div>
                        )}
                      </section>
                    ))}
                  </div>
                  <div className="sectionHead">
                    <span className="lineIcon">
                      <ChartNoAxesCombined size={18} />
                    </span>
                    <h2>Application overview</h2>
                    <i />
                  </div>
                  <div className="metrics">
                    {metrics.map((m, i) => {
                      const Icon = metricIcons[i];
                      return (
                        <button
                          className="card metric"
                          key={m}
                          onClick={() => {
                            filter({ ...defaults, metric: i });
                            navigate("Applications");
                          }}
                        >
                          <div>
                            <span className={"iconTile tone" + i}>
                              <Icon size={18} />
                            </span>
                            <ArrowUpRight size={15} />
                          </div>
                          <strong>
                            {active.filter((j) => metricMatch(j, i)).length}
                          </strong>
                          <span>{m}</span>
                        </button>
                      );
                    })}
                  </div>
                  <Charts jobs={submitted} />
                  <div className="sectionHead">
                    <span className="lineIcon">
                      <Layers size={18} />
                    </span>
                    <h2>Recent applications</h2>
                    <i />
                    <button
                      className="textButton"
                      onClick={() => {
                        filter(defaults);
                        navigate("Applications");
                      }}
                    >
                      View all <ChevronRight size={14} />
                    </button>
                  </div>
                  <div className="card">
                    {table(
                      submitted
                        .slice()
                        .sort((a, b) => b.applied.localeCompare(a.applied))
                        .slice(0, 5),
                    )}
                  </div>
                </>
              ) : (
                <section className="card tracker">
                  <div className="filterrow">
                    <label className="search">
                      <Search size={17} />
                      <input
                        aria-label="Search applications"
                        placeholder="Search company, role or notes"
                        value={filters.search}
                        onChange={(e) =>
                          filter({ ...filters, search: e.target.value })
                        }
                      />
                    </label>
                    <button
                      onClick={() => csv().catch((e) => message(e.message))}
                    >
                      <Download size={15} />
                      Export CSV
                    </button>
                  </div>
                  <div className="filters">
                    {(["stage", "country", "source", "due"] as const).map(
                      (k) => (
                        <label key={k}>
                          {k === "due" ? "Follow-up due" : k}
                          <select
                            aria-label={k === "due" ? "Follow-up due" : k}
                            value={filters[k]}
                            onChange={(e) =>
                              filter({ ...filters, [k]: e.target.value })
                            }
                          >
                            <option value="">All</option>
                            {(k === "stage"
                              ? jobStages
                              : k === "due"
                                ? ["Overdue", "Today", "Upcoming"]
                                : Array.from(
                                    new Set(
                                      pool.map((j) => j[k]).filter(Boolean),
                                    ),
                                  ).sort()
                            ).map((s) => (
                              <option key={s}>{s}</option>
                            ))}
                          </select>
                        </label>
                      ),
                    )}
                    <button onClick={() => filter(defaults)}>
                      Clear filters
                    </button>
                  </div>
                  <div className="results">
                    {filters.metric >= 0 ? metrics[filters.metric] + " · " : ""}
                    {results.length}{" "}
                    {results.length === 1 ? "application" : "applications"}
                  </div>
                  {table(results)}
                </section>
              )}
            </>
          )}
        </div>
      </main>
      {phone && (
        <nav className="phoneTabs" aria-label="Main navigation">
          {navi.map(([p, Icon]) => (
            <button
              key={p}
              aria-current={p === page ? "page" : undefined}
              onClick={() => {
                if (p !== page) filter(defaults);
                navigate(p);
              }}
            >
              <Icon size={18} />
              {p}
            </button>
          ))}
          <button onClick={() => setModal("data")}>
            <HardDrive size={18} />
            Backup
          </button>
        </nav>
      )}
      {editor && (
        <Editor
          job={editor}
          isNew={!jobs.some((j) => j.id === editor.id)}
          save={save}
          close={() => edit(null)}
        />
      )}
      {modal === "delete" && job && (
        <Dialog
          title="Delete job"
          initialFocus={cancelDelete}
          close={() => setModal("")}
        >
          <p>
            Delete your application for {job.role} at {job.company}? This will
            permanently remove the job, its notes, and its history.
          </p>
          <footer>
            <button ref={cancelDelete} onClick={() => setModal("")}>
              Cancel
            </button>
            <button
              className="danger"
              onClick={async () => {
                if (
                  await persist(jobs.filter((record) => record.id !== job.id))
                ) {
                  setModal("");
                  select("");
                  message("Job deleted.");
                }
              }}
            >
              Delete job
            </button>
          </footer>
        </Dialog>
      )}
      {submission && (
        <Dialog title="Mark as applied" close={() => confirmSubmission("")}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save({
                ...submission,
                stage: "Applied",
                applied: String(new FormData(e.currentTarget).get("applied")),
                history: [
                  ...submission.history,
                  { stage: "Applied", date: new Date().toISOString() },
                ],
              });
            }}
          >
            <p>
              {submission.company} · {submission.role}
            </p>
            <label>
              Submission date
              <input
                type="date"
                name="applied"
                defaultValue={today()}
                required
              />
            </label>
            <footer>
              <button type="button" onClick={() => confirmSubmission("")}>
                Cancel
              </button>
              <button className="primary">Confirm submission</button>
            </footer>
          </form>
        </Dialog>
      )}
      {modal === "interview" && job && (
        <InterviewForm job={job} save={save} close={() => setModal("")} />
      )}
      {followJob && (
        <Dialog
          title={
            followJob.follow ? "Reschedule follow-up" : "Schedule follow-up"
          }
          close={() => reschedule(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save({
                ...followJob,
                follow: String(new FormData(e.currentTarget).get("follow")),
              });
            }}
          >
            <label>
              Next follow-up
              <input
                required
                type="date"
                name="follow"
                defaultValue={followJob.follow}
              />
            </label>
            <footer>
              <button className="primary">Save follow-up</button>
            </footer>
          </form>
        </Dialog>
      )}
      {modal === "data" && (
        <Dialog title="Data & backup" close={() => setModal("")}>
          {phone ? (
            <PhoneBackup
              jobs={jobs}
              persist={persist}
              done={(m) => {
                message(m);
                setModal("");
              }}
            />
          ) : (
            <>
              <p>
                {phone
                  ? "Your jobs are saved on this phone."
                  : "Your records are saved on this computer in data/jobs.sqlite."}{" "}
                Download a separate backup of your applications, interviews, and
                stage history. Restore adds missing records and keeps existing
                records with the same ID.
              </p>
              <footer>
                <button onClick={() => restore.current?.click()}>
                  <Upload size={16} />
                  Restore JSON
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    download(
                      "applyfolio-" + day + ".json",
                      JSON.stringify(
                        { version: 1, applications: jobs },
                        null,
                        2,
                      ),
                      "application/json",
                    )
                  }
                >
                  <Download size={16} />
                  Back up JSON
                </button>
              </footer>
            </>
          )}
        </Dialog>
      )}
      <input
        ref={restore}
        hidden
        type="file"
        accept=".json,application/json"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const incoming = parseBackup(await file.text());
            const merged = new Map(jobs.map((j) => [j.id, j]));
            incoming.forEach((j) => {
              if (!merged.has(j.id)) merged.set(j.id, j);
            });
            if (await persist([...merged.values()])) {
              setModal("");
              message(
                "Restore complete. " +
                  (merged.size - jobs.length) +
                  " applications added.",
              );
            }
          } catch {
            setModal("");
            message("Restore failed. Choose a valid Applyfolio JSON backup.");
          }
        }}
      />
      {msg && (
        <div role="status" className="toast">
          {msg}
          <button aria-label="Dismiss notification" onClick={() => message("")}>
            <X size={15} />
          </button>
        </div>
      )}
    </>
  );
}
if (phone) document.documentElement.classList.add("android");
createRoot(document.getElementById("root")!).render(<App />);
