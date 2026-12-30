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

const sections = await Promise.all(
  products.map(async ({ id, name }) => {
    const tools = await reach(people, organization)(person.id).tools(id);
    const rows = tools.map((tool) => {
      const { properties = {}, required = [] } = tool.inputSchema;
      const inputs = Object.keys(properties).map((one) =>
        required.includes(one) ? `**${one}**` : one,
      );
      return `| \`${tool.name}\` | ${plain(firstSentence(tool.description ?? ""))} | ${inputs.join(", ")} |`;
    });
    return `## ${name}\n\n${tools.length} tools. [About ${name}](/sdks/${id})\n\n| Tool | | Inputs |\n| --- | --- | --- |\n${rows.join("\n")}\n`;
  }),
);
writeFileSync(
  join(root, "../agent-kit-docs/reference/tools.md"),
  `# Every agent tool

What an agent can do in each product over MCP, in the words of the product. This list was read from the running servers by \`scripts/list-tools.ts\` of the demo. **Bold** inputs are needed.

An agent that may only read is not offered some of these, and never does more than its person can.

${sections.join("\n")}`,
);
console.log("Wrote ../agent-kit-docs/reference/tools.md");
