<script setup lang="ts">
import { ref } from "vue";
import { withBase } from "vitepress";

const prompt = `Set up Agent Kit for me. Read
https://raw.githubusercontent.com/levanify/agent-kit-demo-app/main/SETUP.md
and follow it. Ask me which products I want before you start.
If there is an app in this folder, connect it too,
so that people sign in once for everything.`;
const copied = ref(false);
async function copy() {
  await navigator.clipboard.writeText(prompt);
  copied.value = true;
  setTimeout(() => (copied.value = false), 2000);
}
/** The same signs as in web/icons.tsx. */
const sdks = [
  ["harness", "Harness", "Claude, GPT and Gemini in one conversation, with approvals", "M4 5h16v11h-8l-4.5 3.8V16H4zM8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"],
  ["access", "Access", "One sign-in, sharing, and what each agent may do", "M12 9a4 4 0 1 0 8 0a4 4 0 1 0-8 0M13 11.7 5 19.5M7.5 17l2.5 2.5M10 14.5l2 2"],
  ["brain", "Brain", "What your firm knows, always with its source", "M12 5.5a3 3 0 0 0-5.4 1.2A3.2 3.2 0 0 0 5 12a3.4 3.4 0 0 0 2 5.6A2.8 2.8 0 0 0 12 18zm0 0a3 3 0 0 1 5.4 1.2A3.2 3.2 0 0 1 19 12a3.4 3.4 0 0 1-2 5.6 2.8 2.8 0 0 1-5 .4"],
  ["memory", "Memory", "What agents remember about each person", "M6 4h12v16l-6-4-6 4zM9.5 9h5"],
  ["tables", "Tables", "Records, views, forms and workflows", "M4 5.5h16v13H4zM4 10h16M4 14.3h16M10 10v8.5"],
  ["office", "Office", "Excel, Word and PowerPoint files, edited together", "M4.5 19.5h15M7 16V11M12 16V5M17 16V8.5"],
  ["whiteboard", "Whiteboard", "Boards to draw on, and diagrams from text", "M4 6h6v5H4zM14 13h6v5h-6zM10 8.5h7V13"],
  ["sites", "Sites", "Small websites with their own data", "M3.5 5h17v14h-17zM3.5 9h17M6.2 7h.01M8.7 7h.01M7 13h5M7 16h8"],
  ["doc-parser", "Doc Parser", "PDFs, scans and Office files, turned into text", "M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 12h5M10 15.5h5"],
];
const lines = Array.from({ length: 18 }, (_, at) => {
  const y = (x: number) =>
    250 - x * 0.09 - at * 7 + Math.sin(x / 170 + at * 0.16) * (34 - at) + Math.sin(x / 61 + at * 0.3) * 9;
  return Array.from({ length: 81 }, (_, step) => `${step ? "L" : "M"}${step * 18} ${y(step * 18).toFixed(1)}`).join("");
});
</script>

<template>
  <div class="front">
    <section class="top">
      <svg class="lines" viewBox="0 0 1440 300" preserveAspectRatio="none" aria-hidden="true">
        <path v-for="line in lines" :key="line" :d="line" />
      </svg>
      <div class="inner">
        <div>
          <h1>The AI workspace that you own</h1>
          <p>
            A chat with the products it works in: spreadsheets, tables, boards, websites and what your firm
            knows. It is nine open-source SDKs. Run them all, or put one in the app you have.
          </p>
          <p class="go">
            <a class="main" :href="withBase('/start/quick-start')">Run the demo</a>
            <a :href="withBase('/start/choose')">Choose your SDKs</a>
          </p>
        </div>
        <div class="prompt">
          <p>
            Give this to your coding agent
            <button type="button" @click="copy">{{ copied ? "Copied" : "Copy" }}</button>
          </p>
          <pre>{{ prompt }}</pre>
        </div>
      </div>
      <img :src="withBase('/story.png')" width="2880" height="1620" alt="The demo platform: an annual report has gone through all nine SDKs, and the model shows that EBITDA can fall by 47% before the loan is in breach" />
    </section>

    <section class="inner">
      <h2>Nine parts that fit, and work alone</h2>
      <ul class="sdks">
        <li v-for="[id, name, does, sign] in sdks" :key="id">
          <a :href="withBase(`/sdks/${id}`)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="sign" /></svg>
            <span><b>{{ name }}</b>{{ does }}</span>
          </a>
        </li>
      </ul>
    </section>

    <section class="inner beside">
      <div>
        <h2>The agent works where you can see it</h2>
        <p>
          What it makes opens beside the chat: a real spreadsheet with live formulas, a real base, a real page.
          You and your colleagues go on in the same file.
        </p>
        <p><a :href="withBase('/start/tour')">Take the tour</a></p>
      </div>
      <img :src="withBase('/workspace.png')" width="2880" height="1620" loading="lazy" alt="The model open in Office, beside the page that made it" />
    </section>

    <section class="inner three">
      <div>
        <h3>Bring your own models</h3>
        <p>Claude, GPT and Gemini each run in their own lab's harness. Change between them in the middle of a chat.</p>
        <a :href="withBase('/integrate/chat')">Add a chat</a>
      </div>
      <div>
        <h3>Decide what agents may do</h3>
        <p>Each person allows an app in each product, and can take it back. Agents never see more than the person they work for.</p>
        <a :href="withBase('/integrate/sign-in')">One sign-in for all</a>
      </div>
      <div>
        <h3>Keep the data with you</h3>
        <p>Everything runs on your computer or your servers. A model sees only what you and your agents send it.</p>
        <a :href="withBase('/integrate/deploy')">Put it on a server</a>
      </div>
    </section>
  </div>
</template>
