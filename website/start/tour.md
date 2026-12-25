# Tour of the demo

The demo is an AI workspace that you run yourself: a chat, and the products it works in. Everything in it is one of the nine SDKs, and each can be taken out.

![The tour, after an annual report has gone through all nine SDKs](/story.png)

## The three pages

| Page | What it is for |
| --- | --- |
| **New chat** | Ask for something. What the agent makes opens beside the chat. Add a file, and Doc Parser reads it. Choose which products it may use, and which model |
| **Take the tour** | One example that needs no model key. It is explained below |
| **Your kit** | Every part of the platform. Turn products on and off, add your own model keys, and plug in any other MCP server |

## From annual report to investment case

Halden Capital looks at Nordvik Marine. Both are made up. The company's annual report goes through all nine SDKs. Every step uses what an earlier one made, and reads its own work back.

| Step | What happens | What is checked |
| --- | --- | --- |
| **Access** | You signed in once. The app may work in six products as your agent | You are in the organization, and all six are allowed |
| **Doc Parser** | The PDF becomes text, with its key figures as a table | Net debt to EBITDA works out at 1.6x, as the report says |
| **Brain** | The report goes where the whole firm can ask about it | A question finds the lenders' limit, and its source |
| **Tables** | The figures become records, beside the diligence tasks | A formula gives the same leverage for every year |
| **Office** | A model with live formulas is built from the records in Tables | The leverage is the same again. EBITDA can fall by 47% before the loan is in breach |
| **Whiteboard** | The tasks in Tables become the path to committee | One box for each task, and nothing overlaps |
| **Sites** | The case becomes a page for the investment committee | It is live, it holds the dates, and it is private |
| **Memory** | It remembers how you like your figures | A related question finds it |
| **Harness** | A model answers from Brain and Tables by itself | The answer has the limit and the leverage |

Three programs work out the leverage. If one of them read a number wrong, its step turns red.

## Things to try

**Be somebody else.** Open the app in a private window and sign in as Ben, a colleague. The terminal shows his email address and password. Ben belongs to the same firm, so he finds the report in Brain. He does not see Mia's tables until Mia shares them, and he never sees Mia's memory. The app may do nothing for him until he allows it.

**Share something.** Open Tables as Mia, choose the base, press **Share** and add Ben. It appears for him at once. Take him off, and it is gone.

**Take back what the app may do.** Choose the name of your organization at the bottom left, then **Your agents**, and remove a product. The next step that needs it says so.

**Ask across products.** With a model key, try "Read the Nordvik Marine report in Brain, and put its three main risks on the committee board as sticky notes." Watch the board while it works.

## Where to look in the code

| File | What it shows |
| --- | --- |
| [`server/story.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/story.ts) | One real call after another to every product |
| [`server/reach.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/reach.ts) | How an app works in the other products for a person |
| [`server/app.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/app.ts) | Sign-in and Harness inside your own server |
| [`server/services.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/services.ts) | The settings that each product is started with |
| [`web/Chat.tsx`](https://github.com/levanify/agent-kit-demo-app/blob/main/web/Chat.tsx) | A whole chat, with approvals |
| [`test/integration`](https://github.com/levanify/agent-kit-demo-app/tree/main/test/integration) | Two people, sharing, and taking access back |
