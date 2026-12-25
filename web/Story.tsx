import { useEffect, useState } from "react";
import { api, type Result, type Step } from "./api.ts";
import type { Goal } from "./App.tsx";

/** What each step takes from the one before, in the words of somebody who has not seen the kit. */
const parts: { step: Step; sdk: string; does: string }[] = [
  { step: "access", sdk: "Access", does: "You signed in once. Every product here knows who you are, and what you let this app do." },
  { step: "doc-parser", sdk: "Doc Parser", does: "Reads the supplier's PDF, table and all." },
  { step: "brain", sdk: "Brain", does: "Keeps the quote where the whole company can ask about it." },
  { step: "tables", sdk: "Tables", does: "Turns its lines into records, and adds a launch plan." },
  { step: "office", sdk: "Office", does: "Builds a budget from those records, with live formulas." },
  { step: "whiteboard", sdk: "Whiteboard", does: "Draws the launch plan from the same records." },
  { step: "sites", sdk: "Sites", does: "Publishes the dates as a page for the team." },
  { step: "memory", sdk: "Memory", does: "Remembers how you like your answers." },
  { step: "harness", sdk: "Harness", does: "Lets Claude, GPT or Gemini answer from all of it, on its own." },
];
const button: Partial<Record<Step, string>> = {
  brain: "Open in Brain",
  tables: "Open the base",
  office: "Open the budget",
  whiteboard: "Open the board",
  sites: "Open in Sites",
  memory: "Open Memory",
};

export function Story({ parserUp, onOpen }: { parserUp: boolean; onOpen(goal: Goal): void }) {
  const [results, setResults] = useState<Partial<Record<Step, Result>>>({});
  const [running, setRunning] = useState<Step>();
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    api<Result[]>("/story").then(
      (all) => setResults(Object.fromEntries(all.map((one) => [one.step, one]))),
      (error: Error) => setProblem(error.message),
    );
  }, []);

  async function run(wanted: readonly Step[]) {
    setProblem(undefined);
    try {
      for (const step of wanted) {
        setRunning(step);
        const result = await api<Result>(`/story/${step}`, "POST");
        setResults((all) => ({ ...all, [step]: result }));
        if (result.status === "failed") break;
      }
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setRunning(undefined);
    }
  }
  async function runAll() {
    await api("/story/restart", "POST");
    setResults({});
    await run(parts.map(({ step }) => step));
  }

  const done = Object.values(results).filter(({ status }) => status === "done").length;
  return (
    <div className="story">
      <div className="lead">
        <h1>A supplier sends a quote. By the time you finish reading, it is a plan.</h1>
        <p>
          Halden Bikes wants to launch the Fjord cargo bike.{" "}
          <a href="/api/sample.pdf" target="_blank" rel="noreferrer">
            The parts quote
          </a>{" "}
          goes through all nine SDKs. Each step uses what an earlier one made, and checks it.
        </p>
        <div className="actions">
          <button type="button" className="main" disabled={running !== undefined} onClick={runAll}>
            {running ? "Running…" : done > 0 ? "Run it again" : "Run the story"}
          </button>
          {!parserUp && <p>Doc Parser is not ready yet. The first start takes a few minutes.</p>}
        </div>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
      </div>
      <ol>
        {parts.map(({ step, sdk, does }) => {
          const result = results[step];
          const state = running === step ? "running" : (result?.status ?? "waiting");
          const { open } = result ?? {};
          return (
            <li key={step} data-state={state} data-step={step}>
              <h2>{sdk}</h2>
              <div>
                <p>{does}</p>
                {running === step && <p className="now">Working…</p>}
                {result && running !== step && (
                  <>
                    <p className="says">{result.says}</p>
                    {result.checks.length > 0 && (
                      <ul className="checks">
                        {result.checks.map(({ says, ok }) => (
                          <li key={says} data-ok={ok}>
                            <span className="mark">{ok ? "✓" : "✗"}</span>
                            <span>
                              {says}
                              {!ok && " (this is not so)"}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {result.text && (
                      <details>
                        <summary>Show what it gave</summary>
                        <pre>{result.text}</pre>
                      </details>
                    )}
                    <div className="actions">
                      {open && (
                        <button type="button" onClick={() => onOpen(open)}>
                          {button[step]}
                        </button>
                      )}
                      {result.status !== "done" && (
                        <button type="button" disabled={running !== undefined} onClick={() => run([step])}>
                          Try this step again
                        </button>
                      )}
                      <small>{(result.milliseconds / 1000).toFixed(1)} s</small>
                    </div>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
