import type { Step } from "./api.ts";

/** Each SDK has one sign, the same everywhere in the app. */
const signs: Record<Step, string> = {
  access:
    "M12 9a4 4 0 1 0 8 0a4 4 0 1 0-8 0M13 11.7 5 19.5M7.5 17l2.5 2.5M10 14.5l2 2",
  "doc-parser": "M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 12h5M10 15.5h5",
  brain:
    "M12 5.5a3 3 0 0 0-5.4 1.2A3.2 3.2 0 0 0 5 12a3.4 3.4 0 0 0 2 5.6A2.8 2.8 0 0 0 12 18zm0 0a3 3 0 0 1 5.4 1.2A3.2 3.2 0 0 1 19 12a3.4 3.4 0 0 1-2 5.6 2.8 2.8 0 0 1-5 .4",
  tables: "M4 5.5h16v13H4zM4 10h16M4 14.3h16M10 10v8.5",
  office: "M4.5 19.5h15M7 16V11M12 16V5M17 16V8.5",
  whiteboard: "M4 6h6v5H4zM14 13h6v5h-6zM10 8.5h7V13",
  sites: "M3.5 5h17v14h-17zM3.5 9h17M6.2 7h.01M8.7 7h.01M7 13h5M7 16h8",
  video: "M3 5h12v14H3zM15 9l6-3v12l-6-3",
  crm: "M4 20v-2a8 6 0 0 1 16 0v2M16 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0",
  kanban: "M3 4h18v16H3zM8 4v10M15 4v7",
  memory: "M6 4h12v16l-6-4-6 4zM9.5 9h5",
  harness:
    "M4 5h16v11h-8l-4.5 3.8V16H4zM8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01",
};
export function Sign({ of }: { of: Step }) {
  return (
    <span className="sign" data-sdk={of} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d={signs[of]} />
      </svg>
    </span>
  );
}

const others = {
  new: "M12 5v14M5 12h14",
  tour: "M5 19V5l7 3 7-3v11l-7 3z",
  kit: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13v7M13 16.5h7",
  chat: "M4 5h16v11h-8l-4.5 3.800V16H4z",
  attach: "M8 12.5l6-6a3 3 0 0 1 4.3 4.300l-8 8a5 5 0 0 1-7-7L11 4",
  send: "M12 19V6M6 11.5 12 5.5l6 6",
  stop: "M7.5 7.5h9v9h-9z",
  close: "M6 6l12 12M18 6 6 18",
  out: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  wide: "M9 4H4v5M15 20h5v-5M4 4l6 6M20 20l-6-6",
  side: "M4 5h16v14H4zM14 5v14",
  bin: "M5 7h14M10 4h4M7 7l1 13h8l1-13",
  menu: "M4 7h16M4 12h16M4 17h16",
};
export const Icon = ({ of }: { of: keyof typeof others }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={others[of]} />
  </svg>
);
