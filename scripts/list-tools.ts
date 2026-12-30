/**
 * Writes `reference/tools.md` of agent-kit-docs, which is expected beside this folder, from what the products of a running demo say about themselves.
 * Run it after an SDK was updated: `pnpm start`, then `pnpm docs:tools`.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readPeople } from "@agent-access/client";
import { projectOf } from "@levanify/harness-server";
import { signInAsOperator, type Prepared } from "../server/access.ts";
import { reach } from "../server/reach.ts";
import { appUrl, kept, load, products, root } from "../server/settings.ts";

const { projects, organization } = JSON.parse(
  load("prepared.json") ?? "{}",
) as Prepared;
const people = readPeople({ ...projects.app }, projectOf(appUrl));
const mia = await signInAsOperator(kept("owner-key"));
await mia.open(`${appUrl}/access/signin?return=/api/me`);
const { person } = await (await mia.send(`${appUrl}/api/me`)).json();

// Text that Markdown or Vue would read as something else.
const plain = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/\{\{/g, "&#123;&#123;")
    .replace(/\|/g, "\\|")
    .replace(/\s+/g, " ");
const firstSentence = (text: string) => {
  // Brain leads with a link to the optional skill. Describe the tool itself.
  const description = text.replace(
    /^.*?skill:\/\/brain-research\/SKILL\.md for the optional (?:SDK |research )?guide\. /,
    "",
  );
  return /^.*?[.](?=\s|$)/s.exec(description)?.[0] ?? description;
};

const started = performance.now();
const visible = await reach(people, organization)(person.id).tools();
const elapsed = Math.round(performance.now() - started);
const publicCatalog = visible.filter((t) => !t.name.startsWith("crm_"));
const schemaBytes = (tools: typeof visible) =>
  tools.reduce(
    (size, t) => size + Buffer.byteLength(JSON.stringify(t.inputSchema)),
    0,
  );
const sections = [
  { id: "kit", name: "Agent Kit" },
  ...products.filter((p) => p.id !== "crm"),
].flatMap(({ id, name }) => {
  const tools = publicCatalog.filter((t) => t.name.startsWith(id + "_"));
  if (!tools.length) return [];
  const page = id === "kit" ? "/integrate/managed" : "/sdks/" + id;
  const rows = tools.map((tool) => {
    const { properties = {}, required = [] } = tool.inputSchema;
    const inputs = Object.keys(properties).map((one) =>
      required.includes(one) ? `**${one}**` : one,
    );
    return `| \`${tool.name}\` | ${plain(firstSentence(tool.description ?? ""))} | ${inputs.join(", ")} |`;
  });
  return [
    `## ${name}\n\n${tools.length} tools · ${schemaBytes(tools).toLocaleString("en-US")} input schema bytes · [About ${name}](${page})\n\n| Tool | Purpose | Inputs |\n| --- | --- | --- |\n${rows.join("\n")}\n`,
  ];
});
if (!sections.length) throw Error("No public tools were discovered.");
writeFileSync(
  join(root, "../agent-kit-docs/reference/tools.md"),
  `# Managed agent tools

This snapshot shows **${publicCatalog.length} model-visible tools** from one authorized demo session. The compact JSON input schemas total **${schemaBytes(publicCatalog).toLocaleString("en-US")} bytes**. The count excludes private CRM tools and callbacks that are visible only to an app panel. **Bold** inputs are required.

Your list depends on the organization, live product availability, consent and role. Personal Memory needs explicit consent. The target product checks access again when called. See [managed discovery](/integrate/managed) and [release versions](/project/releases).

Run \`pnpm docs:tools\` in a running demo checkout with the docs repository beside it to regenerate this snapshot. The command reads tool definitions and does not change the current grant.

${sections.join("\n")}`,
);
console.log("Wrote ../agent-kit-docs/reference/tools.md", {
  tools: publicCatalog.length,
  schemaBytes: schemaBytes(publicCatalog),
  discoveryMs: elapsed,
});
