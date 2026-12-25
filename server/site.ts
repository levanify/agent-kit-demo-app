/** The small site that the story publishes with Agent Sites. */
const manifest = {
  format: 1,
  name: "Fjord launch",
  description: "Dates of the Fjord cargo bike launch.",
  collections: {
    milestones: {
      schema: {
        type: "object",
        properties: { task: { type: "string" }, due: { type: "string" } },
        required: ["task", "due"],
        additionalProperties: false,
      },
      access: { read: "viewer", create: "editor", update: "editor", delete: "editor" },
    },
  },
};
const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Fjord launch</title>
  <style>
    :root { color-scheme: light dark; }
    body { max-width: 38rem; margin: 0 auto; padding: 3rem 1.25rem; font: 1.05rem/1.6 system-ui, sans-serif; }
    h1 { font-size: 2.4rem; line-height: 1.1; margin: 0 0 .5rem; }
    li { display: flex; justify-content: space-between; gap: 1rem; padding: .75rem 0; border-top: 1px solid #8886; }
    ul { list-style: none; padding: 0; margin: 2rem 0; }
    time { font-variant-numeric: tabular-nums; }
  </style>
</head>
<body>
  <main>
    <h1>The Fjord is coming</h1>
    <p>These dates come from the launch plan and change with it.</p>
    <p id="status" role="status">Loading…</p>
    <ul id="list"></ul>
  </main>
  <script type="module">
    import { collection } from "/_sites/client.js";
    const status = document.getElementById("status");
    const list = document.getElementById("list");
    collection("milestones").watch({}, ({ documents }) => {
      status.textContent = documents.length ? "" : "No dates yet.";
      const byDate = documents.map(({ data }) => data).sort((a, b) => a.due.localeCompare(b.due));
      list.replaceChildren(...byDate.map(({ task, due }) => {
        const item = document.createElement("li");
        const when = document.createElement("time");
        when.textContent = due;
        item.append(task, when);
        return item;
      }));
    }, (error) => { status.textContent = error.message; });
  </script>
</body>
</html>
`;
export const siteFiles = [
  { path: "index.html", content: html },
  { path: "site.json", content: JSON.stringify(manifest, null, 2) },
];
/** What the step shows about it. */
export const page = (url: string) => `Live at ${url}`;
