# Choose your SDKs

Each SDK works alone. Take the ones you need and add others later.

## What do you want to do?

| You want | Take |
| --- | --- |
| A chat in your app that can run Claude, GPT and Gemini | [Harness](/sdks/harness) |
| One sign-in for several products, and control over agents | [Access](/sdks/access) |
| Agents that remember a person from one tool to the next | [Memory](/sdks/memory) |
| Answers from a team's emails, meetings and documents, with sources | [Brain](/sdks/brain) |
| Lists of things with states, owners and dates. Forms. Automation | [Tables](/sdks/tables) |
| Excel, Word and PowerPoint files that people and agents edit | [Office](/sdks/office) |
| Flowcharts, sticky notes, workshops | [Whiteboard](/sdks/whiteboard) |
| A small website or shared list, made by an agent | [Sites](/sdks/sites) |
| Text out of PDFs, scans and Office files | [Doc Parser](/sdks/doc-parser) |

## Ones that are easy to mix up

**Memory or Brain?** Memory belongs to one person and fills itself from their conversations with agents. Brain belongs to a team and holds only what somebody chose to put in. Use both if you want both.

**Tables or Office?** Tables is for records: many things of the same kind that change state, such as customers or tasks. Office is for files: a model with its own layout and formulas, a report, a deck.

**Sites or your own app?** Sites are static pages with data and no server code of their own. If you need server code, payments or email, build an app.

**Brain or Doc Parser?** Doc Parser turns one file into text and keeps nothing. Brain keeps text and answers questions about it. In the demo, Doc Parser reads the PDF and Brain keeps it.

## Common combinations

| | SDKs |
| --- | --- |
| **An assistant in your product** | Harness, and Memory so that it knows its user |
| **A team workspace** | Access, Tables, Office, Whiteboard |
| **Answers from company documents** | Access, Brain, Doc Parser, Harness |
| **Everything** | [The demo](./quick-start) |

## Do you need Access?

| Who uses it | Use | |
| --- | --- | --- |
| Only you | An owner key | Each product makes one for you on your own computer. Nothing to set up |
| A team, or several products | [Access](/integrate/sign-in) | One more small server. People sign in once |
| The users of an app you have already | `HOST_APP_URL`, `HOST_APP_SECRET` | Your app says who somebody is. [How](/sdks/access#use-the-sign-in-you-have) |

::: warning Decide before real work begins
People get other IDs when you change from one to another, and then cannot open what they made before.
:::
