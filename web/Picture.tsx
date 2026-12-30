import type { Show, Task } from "./api.ts";

const day = (due: string) =>
  new Date(`${due}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const initials = (name: string) => name.replace(/(\w)\w*\s*/g, "$1").slice(0, 2);
/** Text of a source is Markdown, and only a line of it is shown. */
const plain = (text: string) =>
  text
    .replace(/^#+ .*$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
const wait = (at: number) => ({ animationDelay: `${at * 90}ms` });

/** What a step really made, drawn from its own data. */
export function Picture({ show }: { show: Show }) {
  switch (show.kind) {
    case "access":
      return (
        <div className="access">
          <p>
            <span className="avatar">{initials(show.person)}</span>
            <b>{show.person}</b>
          </p>
          <ul>
            {show.products.map((name, at) => (
              <li key={name} style={wait(at)}>
                {name}
                <small>Read and write</small>
              </li>
            ))}
          </ul>
        </div>
      );
    case "report": {
      const { years, leverage, limit } = show.report;
      return (
        <div className="report">
          <article>
            <h3>Nordvik Marine</h3>
            <p>Annual report 2025</p>
            <table>
              <thead>
                <tr>
                  <th>Year</th>
                  <th>Revenue</th>
                  <th>EBITDA</th>
                  <th>Net debt</th>
                </tr>
              </thead>
              <tbody>
                {years.map(({ year, revenue, ebitda, debt }) => (
                  <tr key={year}>
                    <td>{year}</td>
                    <td>{revenue.toFixed(1)}</td>
                    <td>{ebitda.toFixed(1)}</td>
                    <td>{debt.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Net debt was <mark>{leverage.toFixed(1)} times EBITDA</mark>. It may not exceed{" "}
              <mark>{limit.toFixed(1)} times EBITDA</mark>.
            </p>
            <i className="scan" />
          </article>
        </div>
      );
    }
    case "answer":
      return (
        <Answered
          question={show.question}
          answer={<Passage text={plain(show.passage)} />}
          by={show.source}
        />
      );
    case "tables":
      return (
        <div className="grid">
          <table>
            <thead>
              <tr>
                <th>Year</th>
                <th>Revenue</th>
                <th>EBITDA</th>
                <th>Free cash flow</th>
                <th>Net debt</th>
                <th>Net debt to EBITDA</th>
              </tr>
            </thead>
            <tbody>
              {show.years.map(({ year, revenue, ebitda, cash, debt }, at) => (
                <tr key={year} style={wait(at)}>
                  <td>{year}</td>
                  <td>€{revenue.toFixed(1)}</td>
                  <td>€{ebitda.toFixed(1)}</td>
                  <td>€{cash.toFixed(1)}</td>
                  <td>€{debt.toFixed(1)}</td>
                  <td>{(debt / ebitda).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            In millions of euros. A second table holds the {show.tasks} tasks until the decision.
          </p>
        </div>
      );
    case "model":
      return <Model show={show} />;
    case "plan":
      return <Plan tasks={show.tasks} />;
    case "site": {
      const last = show.years.at(-1);
      const most = Math.max(...show.years.map(({ ebitda }) => ebitda));
      return (
        <div className="browser">
          <p>{new URL(show.url).host}</p>
          <div>
            <h3>Nordvik Marine</h3>
            {last && (
              <dl>
                <div>
                  <dt>Revenue {last.year}</dt>
                  <dd>{last.revenue.toFixed(0)}</dd>
                </div>
                <div>
                  <dt>EBITDA margin</dt>
                  <dd>{((last.ebitda / last.revenue) * 100).toFixed(1)}%</dd>
                </div>
                <div>
                  <dt>Net debt to EBITDA</dt>
                  <dd>{(last.debt / last.ebitda).toFixed(1)}x</dd>
                </div>
              </dl>
            )}
            <div className="bars">
              {show.years.map(({ year, ebitda }, at) => (
                <i key={year} style={{ height: `${(ebitda / most) * 100}%`, ...wait(at) }} />
              ))}
            </div>
          </div>
        </div>
      );
    }
    case "memory":
      return <blockquote className="fact">{show.text}</blockquote>;
    case "chat":
      return <Answered question={show.question} answer={plain(show.answer)} by={show.model} />;
  }
}

function Answered({
  question,
  answer,
  by,
}: {
  question: string;
  answer: React.ReactNode;
  by: string;
}) {
  return (
    <div className="answered">
      <p>{question}</p>
      <blockquote>
        <span>{answer}</span>
        <cite>{by}</cite>
      </blockquote>
    </div>
  );
}
/** The sentence that answers, in the middle of what is around it. */
function Passage({ text }: { text: string }) {
  const found = /[^.]*may not exceed(?:[^.]|\.\d)*\./i.exec(text);
  if (!found) return text.slice(0, 280);
  const before = text.slice(0, found.index).split(". ").at(-1);
  const after = text.slice(found.index + found[0].length, found.index + found[0].length + 60);
  return (
    <>
      {before}
      <mark>{found[0].trim()}</mark>
      {after.slice(0, after.lastIndexOf(".") + 1)}
    </>
  );
}
/** Leverage of each year against what the lenders allow. */
function Model({ show }: { show: Extract<Show, { kind: "model" }> }) {
  const { years, leverage, limit, headroom } = show;
  const top = limit * 1.12;
  return (
    <div className="model">
      <p>
        <strong>{Math.round(headroom * 100)}%</strong>
        EBITDA can fall this far before the loan is in breach
      </p>
      <div
        className="chart"
        role="img"
        aria-label={`Net debt to EBITDA: ${leverage.map((one, at) => `${years[at]?.year} ${one.toFixed(1)}`).join(", ")}. Limit ${limit.toFixed(1)}.`}
      >
        <span className="limit" style={{ bottom: `${(limit / top) * 100}%` }}>
          Lenders allow {limit.toFixed(1)}x
        </span>
        {leverage.map((one, at) => (
          <div key={years[at]?.year}>
            <i style={{ height: `${(one / top) * 100}%`, ...wait(at) }}>
              <b>{one.toFixed(1)}x</b>
            </i>
            <small>{years[at]?.year}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
const Plan = ({ tasks }: { tasks: Task[] }) => (
  <ol className="plan">
    {tasks.map(({ task, due, owner }, at) => (
      <li key={task} style={wait(at)}>
        <time>{day(due)}</time>
        <b>{task}</b>
        <small>{owner}</small>
      </li>
    ))}
  </ol>
);
