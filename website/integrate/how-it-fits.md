# How it fits together

Each product is a server of its own with a web page for people, an address for agents, and its own data. Access tells all of them who somebody is.

<svg class="map" viewBox="0 0 720 330" role="img" aria-label="Your app and Harness on top reach six products in the middle with passes from Access. All of them ask Access at the bottom who somebody is.">
  <rect class="own" x="180" y="10" width="360" height="62" rx="8"/><text x="360" y="37">Your app, with Harness inside</text><text class="small" x="360" y="57">your pages, the chat, your own code</text>
  <path d="M360 72v34M65 106h590M65 106v24M183 106v24M301 106v24M419 106v24M537 106v24M655 106v24"/>
  <text class="small" x="466" y="94">passes: “as this person's agent”</text>
  <g><rect x="12" y="130" width="106" height="54" rx="8"/><text x="65" y="162">Tables</text></g>
  <g><rect x="130" y="130" width="106" height="54" rx="8"/><text x="183" y="162">Office</text></g>
  <g><rect x="248" y="130" width="106" height="54" rx="8"/><text x="301" y="162">Whiteboard</text></g>
  <g><rect x="366" y="130" width="106" height="54" rx="8"/><text x="419" y="162">Sites</text></g>
  <g><rect x="484" y="130" width="106" height="54" rx="8"/><text x="537" y="162">Brain</text></g>
  <g><rect x="602" y="130" width="106" height="54" rx="8"/><text x="655" y="162">Memory</text></g>
  <path d="M65 184v34h590v-34M183 184v34M301 184v34M419 184v34M537 184v34M360 218v34"/>
  <text class="small" x="480" y="240">“who is this, and what may they do?”</text>
  <rect class="own" x="180" y="252" width="360" height="62" rx="8"/><text x="360" y="279">Access</text><text class="small" x="360" y="299">people, organizations, groups, agents</text>
</svg>

Doc Parser is not in the picture. It is a helper without people: your server sends it a file and gets text back.

## Four ideas to know

**A person signs in once.** Open any product, and it asks Access who you are. If you are signed in there, you see nothing of it.

**What you make is yours until you share it.** The Share dialog is the same in every product: a colleague, a group, the whole organization, or somebody outside.

**An agent acts for a person, and never beyond them.** It opens only what its person can open. The person chooses which organization it works for, and whether it may read, write or publish.

**An app gets a pass, not a password.** When your app works in Tables for Mia, it asks Access for a pass. Access gives one only if Mia allowed it. It lasts ten minutes, and Tables sees "Your app, for Mia".

## The two doors of every product

| | Address | For |
| --- | --- | --- |
| MCP | `/mcp` | Claude Code, Codex, Harness and other agents |
| HTTP | `/v1` | Your own code. Not in Sites, which has MCP only |

Both take the same pass or key and do the same things. [Every tool of every product](/reference/tools).

## The steps

1. [One sign-in for all](./sign-in): start Access and connect your products to it.
2. [Work in products from your app](./your-app): make, read and change things for the person who is signed in.
3. [Add a chat](./chat): let a model do the same, and ask before it does.
4. [Show products in your app](./embed): in a frame, or as a React component.

You can stop after any step. The [demo](/start/quick-start) does all four.
