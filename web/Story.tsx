import { useEffect, useRef, useState } from "react";
import { api, type Result, type Step } from "./api.ts";
import type { Goal } from "./App.tsx";
import { Sign } from "./icons.tsx";
import { names, steps } from "./names.ts";
import { Picture } from "./Picture.tsx";

/** What each does with the report, in the words of somebody who has not seen the kit. */
const does: Record<Step, string> = {
  access: "One sign-in for every product, and a say in what each agent may do.",
  "doc-parser": "Reads the annual report, its tables too.",
  brain: "Answers from the report for the whole firm, and names the source.",
  tables: "Keeps the figures and the diligence tasks as records.",
  office: "Builds the model from those records, with live formulas.",
  whiteboard: "Draws the path to the investment committee.",
  sites: "Prepares a draft for review without publishing.",
  video: "Starts a video for review.",
  crm: "Records a follow-up.",
  kanban: "Links a task to the case.",
  memory: "Remembers how you like your figures.",
  harness: "Lets Claude, GPT or Gemini work in all of them.",
};
const button: Partial<Record<Step, string>> = {
  brain: "Open Brain",
  tables: "Open the base",
  office: "Open the model",
  whiteboard: "Open the board",
  sites: "Open Sites",
  video: "Starts a video for review.",
  crm: "Records a follow-up.",
  kanban: "Links a task to the case.",
  memory: "Open Memory",
};

export function Story(props: {
  parserUp: boolean;
  onOpen(goal: Goal): void;
  onKeys(): void;
}) {
  const { parserUp, onOpen, onKeys } = props;
  const [results, setResults] = useState<Partial<Record<Step, Result>>>({});
  const [running, setRunning] = useState<Step>();
  const [chosen, setChosen] = useState<Step>("doc-parser");
  const [problem, setProblem] = useState<string>();
  const follow = useRef(true);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    api<Result[]>("/story").then(
      (all) => {
        setResults(Object.fromEntries(all.map((one) => [one.step, one])));
        if (all.some(({ step }) => step === "office")) setChosen("office");
      },
      (error: Error) => setProblem(error.message),
    );
  }, []);

  // The tour stays mounted while hidden. Keep the selected product visible
  // when the horizontal step list appears or the workspace changes width.
  useEffect(() => {
    const rail = list.current;
    if (!rail) return;
    const reveal = () => {
      const tab = rail.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (tab && rail.scrollWidth > rail.clientWidth) {
        const offset =
          tab.getBoundingClientRect().left - rail.getBoundingClientRect().left;
        rail.scrollLeft += offset - (rail.clientWidth - tab.clientWidth) / 2;
      }
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(rail);
    reveal();
    return () => observer.disconnect();
  }, [chosen]);

  async function run(wanted: readonly Step[]) {
    setProblem(undefined);
    try {
      for (const step of wanted) {
        setRunning(step);
        if (follow.current) setChosen(step);
        const result = await api<Result>(`/story/${step}`, "POST");
        setResults((all) => ({ ...all, [step]: result }));
        setRunning(undefined);
        if (result.status === "failed") break;
        // Most take a tenth of a second, and nobody would see what they made.
        if (step !== wanted.at(-1))
          await new Promise((ready) => setTimeout(ready, 1_300));
      }
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setRunning(undefined);
    }
  }
  const [isBusy, setBusy] = useState(false);
  async function start(wanted: readonly Step[]) {
    setBusy(true);
    follow.current = true;
    try {
      if (wanted.length > 1) {
        await api("/story/restart", "POST");
        setResults({});
      }
      await run(wanted);
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const done = steps.filter((step) => results[step]).length;
  const result = running === chosen ? undefined : results[chosen];
  const { show, open } = result ?? {};
  return (
    <div className="story">
      <header>
        <div>
          <div className="eyebrow">
            Guided tour · {done} of {steps.length} steps processed
          </div>
          <h1>From report to investment case</h1>
          <p>
            How far can earnings fall before Nordvik Marine breaches its loan
            terms?{" "}
            <a href="/api/sample.pdf" target="_blank" rel="noreferrer">
              View the annual report ↗
            </a>
          </p>
        </div>
        <button
          type="button"
          className="main"
          disabled={isBusy}
          onClick={() => start(steps)}
        >
          {isBusy ? "Running…" : done > 0 ? "Run it again" : "Run the analysis"}
        </button>
      </header>
      {!parserUp && (
        <p>Doc Parser is not ready yet. The first start takes a few minutes.</p>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="desk">
        <ol className="steps" ref={list}>
          {steps.map((step) => {
            const state =
              running === step
                ? "running"
                : (results[step]?.status ?? "waiting");
            return (
              <li key={step} data-step={step} data-state={state}>
                <button
                  type="button"
                  aria-pressed={chosen === step}
                  onClick={() => {
                    follow.current = false;
                    setChosen(step);
                  }}
                >
                  <Sign of={step} />
                  <span>{names[step]}</span>
                  <small>
                    {state === "done"
                      ? `${((results[step]?.milliseconds ?? 0) / 1000).toFixed(1)} s`
                      : state === "running"
                        ? "Working"
                        : state === "skipped"
                          ? "Skipped"
                          : state === "failed"
                            ? "Failed"
                            : ""}
                  </small>
                </button>
              </li>
            );
          })}
        </ol>
        <section className="stage" aria-live="polite" data-of={chosen}>
          <header>
            <div className="eyebrow">
              Step {steps.indexOf(chosen) + 1} / {steps.length}
            </div>
            <h2>{names[chosen]}</h2>
            <p>{does[chosen]}</p>
          </header>
          <div className="picture" key={`${chosen}-${result?.milliseconds}`}>
            {show ? (
              <Picture show={show} />
            ) : !result && running !== chosen ? (
              <div className="brief">
                <div className="eyebrow">Source document · Sample PDF</div>
                <h3>Nordvik Marine</h3>
                <p>Annual report 2025</p>
                <div className="cover" aria-hidden="true" />
                <a href="/api/sample.pdf" target="_blank" rel="noreferrer">
                  Read the report ↗
                </a>
              </div>
            ) : (
              <p className="empty">
                {result ? (
                  result.says
                ) : (
                  <span className="working">Working</span>
                )}
              </p>
            )}
          </div>
          <footer>
            {!result && (
              <p>
                {isBusy
                  ? "Analysis in progress…"
                  : "Run the analysis, then select a step to inspect its results."}
              </p>
            )}
            <ul className="checks">
              {result?.checks.map(({ says, ok }) => (
                <li key={says} data-ok={ok}>
                  <span className="mark">{ok ? "✓" : "✗"}</span>
                  <span>
                    {says}
                    {!ok && " (this is not so)"}
                  </span>
                </li>
              ))}
            </ul>
            <div className="actions">
              {result && result.status !== "done" && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => start([chosen])}
                >
                  Try this step again
                </button>
              )}
              {result?.status === "skipped" && chosen === "harness" && (
                <button type="button" className="main" onClick={onKeys}>
                  Add a key
                </button>
              )}
              {show?.kind === "site" && (
                <a href={show.url} target="_blank" rel="noreferrer">
                  See the page
                </a>
              )}
              {open && (
                <button
                  type="button"
                  className="main"
                  onClick={() => onOpen(open)}
                >
                  {button[chosen]}
                </button>
              )}
            </div>
          </footer>
        </section>
      </div>
    </div>
  );
}
