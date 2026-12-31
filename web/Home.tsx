import type { ReactNode } from "react";
import { Sign } from "./icons.tsx";
import type { Me, ProductId } from "./types.ts";

const ideas: { of: ProductId; title: string; text: string }[] = [
  {
    of: "tables",
    title: "Plan a launch",
    text: "Build a launch tracker for web and Android. Include an owner, decision and next step for each platform.",
  },
  {
    of: "office",
    title: "Model a budget",
    text: "Create a launch budget in a spreadsheet. Compare three scenarios with formulas and label your assumptions.",
  },
  {
    of: "whiteboard",
    title: "Map dependencies",
    text: "Draw a release plan from QA to rollout. Show what blocks launch and where we need approval.",
  },
  {
    of: "sites",
    title: "Brief the team",
    text: "Draft a private launch page with milestones, risks and owners. Ask before publishing.",
  },
];
const lines = Array.from({ length: 16 }, (_, at) => {
  const y = (x: number) =>
    250 -
    x * 0.09 -
    at * 7 +
    Math.sin(x / 170 + at * 0.16) * (34 - at) +
    Math.sin(x / 61 + at * 0.3) * 9;
  return Array.from(
    { length: 81 },
    (_, step) => `${step ? "L" : "M"}${step * 18} ${y(step * 18).toFixed(1)}`,
  ).join("");
});
const Lines = () => (
  <svg className="lines" viewBox="0 0 1440 300" preserveAspectRatio="none" aria-hidden="true">
    {lines.map((path) => (
      <path key={path} d={path} pathLength={1} />
    ))}
  </svg>
);

/** Before a chat has its first message. */
export function Home(props: {
  me: Me;
  children: ReactNode;
  onIdea(text: string): void;
  onTour(): void;
}) {
  const { me, children, onIdea, onTour } = props;
  return (
    <div className="home">
      <div>
        <div className="eyebrow">
          {me.organizations.find((o) => o.id === me.organization)?.name ?? "Personal workspace"}
        </div>
        <h1>What should we build, {me.person.name.split(" ")[0]}?</h1>
        {children}
        <ul className="ideas">
          {ideas.map(({ of, title, text }) => (
            <li key={text}>
              <button type="button" title={text} onClick={() => onIdea(text)}>
                <Sign of={of} />
                {title}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="tour" onClick={onTour}>
          <Sign of="doc-parser" />
          <span>
            <b>Try the guided analysis</b>
            <small>
              Turn a sample PDF into a working financial model. No key needed for the first eight
              steps.
            </small>
          </span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
      <Lines />
    </div>
  );
}
