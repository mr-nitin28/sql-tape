import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ListFilter,
  ChevronRight,
  Clock3,
  FlaskConical,
  GraduationCap,
  Lightbulb,
  Play,
  Search,
  X,
} from "lucide-react";
import { SqlCode } from "../components/SqlCode";
import { IconButton } from "../components/ui";
import { interviews, lessons, qaScenarios } from "../content/library";
import type { Challenge } from "../content/library";
import type { DatasetId } from "../datasets/manifests";
import { datasetOptions } from "../datasets/manifests";
import { normalizeError } from "../engine/protocol";
import type { Evaluation } from "../engine/protocol";
import { WorkerClient } from "../engine/worker-client";
import { metadata } from "../storage/local";
import type { Assessment, Progress } from "../storage/local";

export type LearningMode = "learn" | "interviews" | "qa";
type Props = {
  mode: LearningMode;
  openInWorkbench: (
    sql: string,
    title: string,
    dataset?: DatasetId,
  ) => Promise<void>;
};

const topics = [...new Set(lessons.map((lesson) => lesson.topic))];

export default function Learning({ mode, openInWorkbench }: Props) {
  const [browsing, setBrowsing] = useState(false);
  const indexToggle = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState("");
  const [dataset, setDataset] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const list = useRef<HTMLDivElement>(null);
  const [reveal, setReveal] = useState(false);
  const [hint, setHint] = useState(false);
  const [grading, setGrading] = useState(false);
  const [verdict, setVerdict] = useState<Evaluation>();
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const [assessment, setAssessment] = useState<Assessment>();
  const [now, setNow] = useState(Date.now());
  const running =
    mode === "interviews" &&
    assessment &&
    !assessment.submitted &&
    now < assessment.deadline;
  const library = mode === "interviews" ? interviews : qaScenarios;
  const matches = (title: string) =>
    title.toLowerCase().includes(search.trim().toLowerCase());
  const visibleChallenges = library.filter((challenge) =>
    running
      ? assessment.ids.includes(challenge.id)
      : (!dataset || challenge.datasetId === dataset) &&
        (!filter || challenge.difficulty === filter) &&
        matches(challenge.title),
  );
  const visibleLessons = lessons.filter(
    (lesson) =>
      (!dataset || (lesson.dataset ?? "company") === dataset) &&
      (!filter || lesson.topic === filter) &&
      matches(lesson.title),
  );
  const available = new Set(
    mode === "learn"
      ? lessons.map((entry) => entry.dataset ?? "company")
      : library.map((entry) => entry.datasetId),
  );
  const ids =
    mode === "learn"
      ? visibleLessons.map((entry) => entry.title)
      : visibleChallenges.map((entry) => entry.id);
  const completed = ids.filter((id) => progress[id]?.passed).length;
  const lesson = visibleLessons[selected] ?? visibleLessons[0];
  const challenge = visibleChallenges[selected] ?? visibleChallenges[0];
  const answer = challenge ? (answers[challenge.id] ?? "") : "";
  useEffect(() => {
    const container = list.current;
    const active = container?.querySelector<HTMLElement>(".selected");
    if (!container || !active) return;
    const offset = active.offsetTop - container.scrollTop;
    if (offset < 0) container.scrollTop = active.offsetTop;
    else if (offset + active.offsetHeight > container.clientHeight)
      container.scrollTop +=
        offset + active.offsetHeight - container.clientHeight;
  }, [selected, filter, dataset, search, running, browsing]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const db = await metadata();
      const tx = db.transaction("progress");
      const [keys, entries, session] = await Promise.all([
        tx.store.getAllKeys(),
        tx.store.getAll(),
        db.get("settings", "assessment"),
      ]);
      if (!active) return;
      setProgress(Object.fromEntries(keys.map((key, i) => [key, entries[i]])));
      if (session && typeof session === "object") setAssessment(session);
    })().catch((error: unknown) => {
      if (active) setError(normalizeError(error).message);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [running]);

  function pick(index: number) {
    setSelected(index);
    setVerdict(undefined);
    setHint(false);
    setReveal(false);
    setError("");
  }

  async function record(
    id: string,
    passed: boolean,
    markAssessment?: Assessment,
  ) {
    const db = await metadata();
    const tx = db.transaction(["progress", "settings"], "readwrite");
    const old = await tx.objectStore("progress").get(id);
    const entry = {
      attempts: (old?.attempts ?? 0) + 1,
      passed: Boolean(old?.passed || passed),
    };
    await tx.objectStore("progress").put(entry, id);
    let updated: Assessment | undefined;
    if (markAssessment) {
      const latest = await tx.objectStore("settings").get("assessment");
      if (
        latest &&
        typeof latest === "object" &&
        latest.deadline === markAssessment.deadline &&
        !latest.submitted
      ) {
        updated = {
          ...latest,
          attempted: [...new Set([...latest.attempted, id])],
          correct: passed
            ? [...new Set([...latest.correct, id])]
            : latest.correct,
        };
        await tx.objectStore("settings").put(updated, "assessment");
      }
    }
    await tx.done;
    setProgress((current) => ({ ...current, [id]: entry }));
    if (updated) setAssessment(updated);
  }

  async function grade(task: Challenge) {
    if (!answer.trim() || grading) return;
    setGrading(true);
    setVerdict(undefined);
    setError("");
    const attempt =
      running && assessment && Date.now() < assessment.deadline
        ? assessment
        : undefined;
    const worker = new WorkerClient();
    try {
      const result = await worker.send(
        { op: "evaluate", challenge: task.id, sql: answer },
        30000,
      );
      setVerdict(result);
      await record(task.id, result.passed, attempt);
    } catch (error) {
      setError(`Evaluation unavailable. ${normalizeError(error).message}`);
    } finally {
      worker.terminate("Evaluation complete.");
      setGrading(false);
      setNow(Date.now());
    }
  }

  async function saveAssessment(next: Assessment) {
    await (await metadata()).put("settings", next, "assessment");
    setAssessment(next);
    setNow(Date.now());
  }

  function startAssessment() {
    setFilter("");
    setDataset("");
    setSearch("");
    pick(0);
    setAnswers({});
    setBrowsing(false);
    void saveAssessment({
      deadline: Date.now() + 15 * 60000,
      ids: interviews.slice(0, 10).map((entry) => entry.id),
      attempted: [],
      correct: [],
      submitted: false,
    }).catch((error: unknown) => setError(normalizeError(error).message));
  }

  const open = (sql: string, title: string, dataset?: DatasetId) => {
    void openInWorkbench(sql, title, dataset).catch((error: unknown) =>
      setError(normalizeError(error).message),
    );
  };
  const section =
    mode === "learn"
      ? {
          name: "Learn SQL",
          description: "Build PostgreSQL skills one concept at a time.",
          icon: BookOpen,
        }
      : mode === "interviews"
        ? {
            name: "Interview practice",
            description:
              "Write a query and check it against several sets of data.",
            icon: GraduationCap,
          }
        : {
            name: "QA Lab",
            description: "Find data issues and verify your fixes with SQL.",
            icon: FlaskConical,
          };
  const remaining = Math.max(
    0,
    Math.ceil(((assessment?.deadline ?? now) - now) / 1000),
  );

  return (
    <main className="learning-page" id="main">
      <div className="page-intro practice-intro">
        <span className="practice-icon">
          <section.icon />
        </span>
        <div>
          <h1>{section.name}</h1>
          <p>{section.description}</p>
        </div>
      </div>
      {mode === "interviews" && (
        <div className="assessment-bar" data-running={Boolean(running)}>
          <Clock3 />
          <div>
            <strong>
              {running
                ? "Assessment in progress"
                : assessment
                  ? "Assessment results"
                  : "Timed assessment"}
            </strong>
            <p>
              {running
                ? `${assessment.attempted.length} of ${assessment.ids.length} attempted`
                : assessment
                  ? `${assessment.correct.length}/${assessment.attempted.length} correct out of attempted · ${assessment.correct.length}/${assessment.ids.length} correct overall`
                  : "10 questions · 15 minutes"}
            </p>
          </div>
          {running ? (
            <>
              <time>
                {Math.floor(remaining / 60)}:
                {String(remaining % 60).padStart(2, "0")}
              </time>
              <button
                className="button"
                disabled={grading}
                onClick={() =>
                  void saveAssessment({ ...assessment, submitted: true }).catch(
                    (error: unknown) => setError(normalizeError(error).message),
                  )
                }
              >
                Submit assessment
              </button>
            </>
          ) : (
            <button
              className="button"
              disabled={grading}
              onClick={startAssessment}
            >
              {assessment ? "Start new assessment" : "Start assessment"}
            </button>
          )}
        </div>
      )}
      <div className="learning-layout">
        <aside
          className="lesson-index"
          aria-label={mode === "learn" ? "Lessons" : "Challenges"}
        >
          <button
            type="button"
            ref={indexToggle}
            className="browse-lessons"
            aria-expanded={browsing}
            aria-controls="practice-library"
            onClick={() => setBrowsing(!browsing)}
          >
            <ListFilter />{" "}
            {mode === "learn" ? "Browse lessons" : "Browse challenges"}
            <ChevronDown />
          </button>
          <div id="practice-library" data-open={browsing}>
            <div className="lesson-filter">
              {available.size > 1 && !running && (
                <label>
                  Dataset
                  <select
                    value={dataset}
                    disabled={grading}
                    onChange={(event) => {
                      setDataset(event.target.value);
                      pick(0);
                    }}
                  >
                    <option value="">All datasets</option>
                    {datasetOptions
                      .filter((option) => available.has(option.id))
                      .map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.title}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label>
                <span>{mode === "learn" ? "Topic" : "Difficulty"}</span>
                <select
                  disabled={Boolean(running || grading)}
                  value={filter}
                  onChange={(event) => {
                    setFilter(event.target.value);
                    pick(0);
                  }}
                >
                  <option value="">
                    All {mode === "learn" ? "topics" : "levels"}
                  </option>
                  {(mode === "learn"
                    ? topics
                    : ["beginner", "intermediate", "advanced"]
                  ).map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              <div className="practice-search-box">
                <Search aria-hidden="true" />
                <input
                  aria-label="Search practice titles"
                  placeholder="Search titles…"
                  value={search}
                  disabled={Boolean(running || grading)}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    pick(0);
                  }}
                />
                {search && !running && (
                  <IconButton
                    label="Clear title search"
                    onClick={() => {
                      setSearch("");
                      pick(0);
                    }}
                  >
                    <X />
                  </IconButton>
                )}
              </div>
              {!running && (
                <div className="progress-summary">
                  <span>
                    {completed} of {ids.length} complete
                  </span>
                  <progress
                    aria-label="Completion in current list"
                    value={completed}
                    max={Math.max(1, ids.length)}
                  />
                </div>
              )}
            </div>
            <div className="lesson-list" ref={list}>
              {(mode === "learn"
                ? visibleLessons.map((row) => ({
                    id: row.title,
                    title: row.title,
                    info: row.topic,
                  }))
                : visibleChallenges.map((row) => ({
                    id: row.id,
                    title: row.title,
                    info: row.difficulty,
                  }))
              ).map((entry, index) => (
                <button
                  type="button"
                  key={entry.id}
                  className={index === selected ? "selected" : ""}
                  aria-pressed={index === selected}
                  disabled={grading}
                  onClick={() => {
                    pick(index);
                    if (browsing) {
                      setBrowsing(false);
                      indexToggle.current?.focus();
                    }
                  }}
                >
                  <span className="lesson-number" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>
                    <strong>{entry.title}</strong>
                    <small>{entry.info}</small>
                  </span>
                  {progress[entry.id]?.passed && (
                    <Check className="success-icon" aria-label="Completed" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </aside>
        <article className="lesson-content">
          {ids.length > 0 && (
            <div className="lesson-position">
              <span>
                {mode === "learn" ? "Lesson" : "Challenge"} {selected + 1} of{" "}
                {ids.length}
              </span>
              <IconButton
                label={
                  mode === "learn" ? "Previous lesson" : "Previous challenge"
                }
                disabled={grading || selected === 0}
                onClick={() => pick(selected - 1)}
              >
                <ChevronLeft />
              </IconButton>
              <IconButton
                label={mode === "learn" ? "Next lesson" : "Next challenge"}
                disabled={grading || selected >= ids.length - 1}
                onClick={() => pick(selected + 1)}
              >
                <ChevronRight />
              </IconButton>
            </div>
          )}
          {mode === "learn" && lesson ? (
            <>
              <h2>{lesson.title}</h2>
              <p className="objective">{lesson.objective}</p>
              <p>{lesson.explanation}</p>
              <div className="section-heading">
                <h3>Example</h3>
                <button
                  className="button primary"
                  onClick={() =>
                    open(lesson.example, lesson.title, lesson.dataset)
                  }
                >
                  <ArrowUpRight /> Open in workbench
                </button>
              </div>
              <SqlCode sql={lesson.example} label="Example query" />
              <h3>Practice</h3>
              <p>{lesson.practice}</p>
              <div className="inline-actions wrap">
                <button
                  className="button"
                  onClick={() =>
                    open(
                      "-- " + lesson.practice + "\n",
                      lesson.title,
                      lesson.dataset,
                    )
                  }
                >
                  Open exercise
                </button>
                <button
                  className="button"
                  aria-expanded={reveal}
                  onClick={() => setReveal(!reveal)}
                >
                  {reveal ? "Hide answer" : "Show answer"}
                </button>
                <button
                  className="button"
                  disabled={progress[lesson.title]?.passed}
                  onClick={() =>
                    void record(lesson.title, true).catch((error: unknown) =>
                      setError(normalizeError(error).message),
                    )
                  }
                >
                  <Check />
                  {progress[lesson.title]?.passed
                    ? "Completed"
                    : "Mark complete"}
                </button>
              </div>
              {reveal && <SqlCode sql={lesson.answer} label="Answer" />}
            </>
          ) : mode !== "learn" && challenge ? (
            <>
              <h2>{challenge.title}</h2>
              <p className="objective">{challenge.prompt}</p>
              <div className="meta-badges">
                <span className="meta-badge">
                  Dataset{" "}
                  {
                    datasetOptions.find(
                      (entry) => entry.id === challenge.datasetId,
                    )?.title
                  }
                </span>
                <span className="meta-badge" data-level={challenge.difficulty}>
                  {challenge.difficulty}
                </span>
                <span className="meta-badge">
                  {challenge.kind === "read"
                    ? "Read-only"
                    : "Data or schema change"}
                </span>
                <span className="meta-badge">
                  {challenge.ordered ? "Order matters" : "Any row order"}
                </span>
              </div>
              <label className="answer-label">
                <span className="answer-label-row">
                  <span>Your SQL</span>
                  <span className="answer-shortcut" aria-hidden="true">
                    Ctrl / Cmd + Enter to check
                  </span>
                </span>
                <textarea
                  value={answer}
                  onChange={(event) => {
                    setAnswers({
                      ...answers,
                      [challenge.id]: event.target.value,
                    });
                    setVerdict(undefined);
                    setError("");
                  }}
                  onKeyDown={(event) => {
                    if (
                      (event.ctrlKey || event.metaKey) &&
                      event.key === "Enter"
                    ) {
                      event.preventDefault();
                      void grade(challenge);
                    }
                  }}
                  spellCheck={false}
                  placeholder="Write a single PostgreSQL statement…"
                  rows={9}
                  disabled={grading}
                />
              </label>
              <div className="inline-actions wrap">
                <button
                  className="button primary"
                  disabled={!answer.trim() || grading}
                  onClick={() => void grade(challenge)}
                >
                  <Play size={15} />{" "}
                  {grading ? "Checking fixtures…" : "Check answer"}
                </button>
                {!running && (
                  <>
                    <button
                      className="button"
                      aria-expanded={hint}
                      onClick={() => setHint(!hint)}
                    >
                      <Lightbulb /> Hint
                    </button>
                    <button
                      className="button"
                      aria-expanded={reveal}
                      onClick={() => setReveal(!reveal)}
                    >
                      {reveal ? "Hide solution" : "Show solution"}
                    </button>
                  </>
                )}
              </div>
              {hint && !running && (
                <p className="hint-inline">{challenge.hint}</p>
              )}
              {verdict && (
                <p
                  className={verdict.passed ? "success-inline" : "error-inline"}
                  role="status"
                >
                  {verdict.message}
                </p>
              )}
              {reveal && !running && (
                <div className="solution">
                  <h3>Reference solution</h3>
                  <SqlCode sql={challenge.reference} label="Reference SQL" />
                  <p>{challenge.explanation}</p>
                  {challenge.scenario && (
                    <>
                      <h3>Fix verification</h3>
                      <p>{challenge.scenario}</p>
                    </>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="empty-inline">No entries match this filter.</p>
          )}
          {error && (
            <p className="error-inline" role="alert">
              {error}
            </p>
          )}
        </article>
      </div>
    </main>
  );
}
