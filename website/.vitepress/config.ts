import { defineConfig } from "vitepress";

const sdk = (text: string, name: string) => ({ text, link: `/sdks/${name}` });
/** The address on GitHub Pages is https://<owner>.github.io/<repository>/. */
const base = process.env.DOCS_BASE ?? "/agent-kit-demo-app/";
export default defineConfig({
  title: "Agent Kit",
  description: "Nine open-source SDKs for apps that people and AI agents work in together.",
  base,
  cleanUrls: true,
  lastUpdated: true,
  // Links to a program on the reader's own computer.
  ignoreDeadLinks: [/^https?:\/\/(localhost|127\.0\.0\.1)/],
  head: [["link", { rel: "icon", type: "image/svg+xml", href: `${base}logo.svg` }]],
  themeConfig: {
    logo: { light: "/logo.svg", dark: "/logo-dark.svg" },
    search: { provider: "local" },
    outline: [2, 3],
    nav: [
      { text: "Get started", link: "/start/set-up" },
      { text: "Integrate", link: "/integrate/how-it-fits" },
      { text: "SDKs", link: "/sdks/" },
      { text: "Reference", link: "/reference/settings" },
    ],
    sidebar: [
      {
        text: "Get started",
        items: [
          { text: "Set it up with your agent", link: "/start/set-up" },
          { text: "Run the demo", link: "/start/quick-start" },
          { text: "Tour of the demo", link: "/start/tour" },
          { text: "Choose your SDKs", link: "/start/choose" },
        ],
      },
      {
        text: "Integrate",
        items: [
          { text: "How it fits together", link: "/integrate/how-it-fits" },
          { text: "1. One sign-in for all", link: "/integrate/sign-in" },
          { text: "2. Work in products from your app", link: "/integrate/your-app" },
          { text: "3. Add a chat", link: "/integrate/chat" },
          { text: "4. Show products in your app", link: "/integrate/embed" },
          { text: "Connect Claude Code and others", link: "/integrate/agents" },
          { text: "Put it on a server", link: "/integrate/deploy" },
          { text: "When something goes wrong", link: "/integrate/troubleshooting" },
        ],
      },
      {
        text: "The nine SDKs",
        items: [
          { text: "At a glance", link: "/sdks/" },
          ...[
            sdk("Access", "access"),
            sdk("Harness", "harness"),
            sdk("Brain", "brain"),
            sdk("Memory", "memory"),
            sdk("Tables", "tables"),
            sdk("Office", "office"),
            sdk("Whiteboard", "whiteboard"),
            sdk("Sites", "sites"),
            sdk("Doc Parser", "doc-parser"),
          ],
        ],
      },
      {
        text: "Reference",
        items: [
          { text: "Settings and ports", link: "/reference/settings" },
          { text: "API conventions", link: "/reference/api" },
          { text: "Every agent tool", link: "/reference/tools" },
          { text: "Words we use", link: "/reference/words" },
        ],
      },
      {
        text: "Project",
        items: [{ text: "Known issues and ideas", link: "/project/issues-and-ideas" }],
      },
    ],
    socialLinks: [{ icon: "github", link: "https://github.com/levanify/agent-kit-demo-app" }],
    editLink: {
      pattern: "https://github.com/levanify/agent-kit-demo-app/edit/main/website/:path",
      text: "Improve this page",
    },
  },
});
