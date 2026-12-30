/** The page for the investment committee that the story drafts with Agent Sites. */
const collection = (properties: Record<string, { type: string }>) => ({
  schema: {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  },
  access: {
    read: "viewer",
    create: "editor",
    update: "editor",
    delete: "editor",
  },
});
const text = { type: "string" };
const number = { type: "number" };
const manifest = {
  format: 1,
  name: "Nordvik Marine",
  description: "The case for the investment committee.",
  collections: {
    figures: collection({
      year: text,
      revenue: number,
      ebitda: number,
      debt: number,
    }),
    steps: collection({ task: text, due: text, owner: text }),
  },
};
const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Nordvik Marine</title>
  <style>
    :root { color-scheme: light dark; --line: light-dark(#dcdfdd, #303633); --soft: light-dark(#5f6864, #9aa5a0); --main: light-dark(#0b6b50, #5cc9a4); }
    * { box-sizing: border-box; }
    body { margin: 0; font: 16px/1.55 system-ui, sans-serif; background: light-dark(#fff, #111412); color: light-dark(#111614, #eef2f0); }
    main { max-width: 860px; margin: 0 auto; padding: clamp(32px, 7vw, 80px) 24px; }
    h1 { font-size: clamp(34px, 6vw, 56px); line-height: 1.05; font-weight: 550; letter-spacing: -.03em; margin: 0 0 12px; }
    h2 { font-size: 18px; font-weight: 600; margin: 52px 0 12px; }
    p { margin: 0; color: var(--soft); }
    dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 24px; margin: 44px 0 0; padding: 24px 0; border: solid var(--line); border-width: 1px 0; }
    dt { color: var(--soft); font-size: 14px; }
    dd { margin: 0; font-size: 34px; letter-spacing: -.02em; }
    #bars { display: flex; gap: 20px; align-items: end; height: 210px; }
    #bars div { flex: 1; display: grid; gap: 6px; }
    #bars i { background: var(--main); border-radius: 3px 3px 0 0; }
    ul { list-style: none; margin: 0; padding: 0; }
    li { display: grid; grid-template-columns: 1fr auto; gap: 4px 20px; padding: 13px 0; border-top: 1px solid var(--line); }
    li span { color: var(--soft); }
  </style>
</head>
<body>
  <main>
    <h1>Nordvik Marine</h1>
    <p>For the investment committee. In millions of euros.</p>
    <p id="status" role="status">Loading…</p>
    <dl id="key"></dl>
    <h2>EBITDA</h2>
    <div id="bars"></div>
    <h2>Until the decision</h2>
    <ul id="steps"></ul>
  </main>
  <script type="module">
    import { collection } from "/_sites/client.js";
    const $ = (id) => document.getElementById(id);
    const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const failed = (error) => { $("status").textContent = error.message; };
    const listed = (documents, by) => documents.map(({ data }) => data).sort((a, b) => a[by].localeCompare(b[by]));
    collection("figures").watch({}, ({ documents }) => {
      $("status").textContent = "";
      const years = listed(documents, "year");
      const last = years.at(-1);
      if (!last) return;
      $("key").replaceChildren(...[
        ["Revenue " + last.year, last.revenue.toFixed(0)],
        ["EBITDA margin", (last.ebitda / last.revenue * 100).toFixed(1) + "%"],
        ["Net debt to EBITDA", (last.debt / last.ebitda).toFixed(1) + "x"],
      ].map(([name, value]) => { const box = make("div", ""); box.append(make("dt", name), make("dd", value)); return box; }));
      const most = Math.max(...years.map(({ ebitda }) => ebitda));
      $("bars").replaceChildren(...years.map(({ year, ebitda }) => {
        const box = make("div", "");
        const bar = make("i", "");
        bar.style.height = ebitda / most * 150 + "px";
        box.append(make("b", ebitda.toFixed(1)), bar, make("span", year));
        return box;
      }));
    }, failed);
    collection("steps").watch({}, ({ documents }) => {
      $("steps").replaceChildren(...listed(documents, "due").map(({ task, due, owner }) => {
        const item = make("li", "");
        const day = new Date(due + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long" });
        item.append(make("b", task), make("time", day), make("span", owner));
        return item;
      }));
    }, failed);
  </script>
</body>
</html>
`;
export const siteFiles = [
  { path: "index.html", content: html },
  { path: "site.json", content: JSON.stringify(manifest, null, 2) },
];
/** What the step shows about it. */
export const page = (url: string) => `Draft at ${url}`;
