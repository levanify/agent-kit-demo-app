# Tour of the demo

Halden Bikes, a made-up company, wants to launch a cargo bike. A supplier sends a quote as a PDF. The story carries that quote through all nine SDKs, and every step uses what an earlier one made.

![The story page of the demo, with its first steps done](/story.png)

| Step | What happens | What is checked |
| --- | --- | --- |
| **Access** | You signed in once. The app may work in six products as your agent | You are in the organization, and all six are allowed |
| **Doc Parser** | The PDF becomes text, with its table as a table | The lines add up to the supplier's total, €54,720.00 |
| **Brain** | The quote goes where the whole company can ask about it | A question finds the right passage and its source |
| **Tables** | Its lines become records, beside a launch plan | The Amount formula gives the same total |
| **Office** | A budget is built from the records in Tables | The spreadsheet works out the same total again |
| **Whiteboard** | The launch plan in Tables becomes a diagram | One box for each task, and nothing overlaps |
| **Sites** | The dates become a page for the team | It is live, it holds the dates, and it is private |
| **Memory** | It remembers how you like your answers | A related question finds it |
| **Harness** | A model answers from Brain and Tables by itself | The answer has the right date and total |

The total is worked out three times by three programs. If one of them read a number wrong, a step turns red.

## Things to try

**Be somebody else.** Open the app in a private window and sign in as Ben, a colleague. The terminal shows his email address and password. Ben belongs to the same company, so he finds the quote in Brain. He does not see Mia's tables until Mia shares them, and he never sees Mia's memory. The app may do nothing for him until he allows it.

**Share something.** Open Tables as Mia, choose the base, press **Share** and add Ben. It appears for him at once. Take him off, and it is gone.

**Take back what the app may do.** Choose **People and agents**, then **Your agents**, and remove a product. The next step that needs it says so.

**Ask across products.** With a model key, try "Put the terms of the Voltra quote on the launch board as sticky notes." Watch the board while it works.

## Where to look in the code

| File | What it shows |
| --- | --- |
| [`server/story.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/story.ts) | One real call after another to every product |
| [`server/reach.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/reach.ts) | How an app works in the other products for a person |
| [`server/app.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/app.ts) | Sign-in and Harness inside your own server |
| [`server/services.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/services.ts) | The settings that each product is started with |
| [`web/Chat.tsx`](https://github.com/levanify/agent-kit-demo-app/blob/main/web/Chat.tsx) | A whole chat, with approvals |
| [`test/integration`](https://github.com/levanify/agent-kit-demo-app/tree/main/test/integration) | Two people, sharing, and taking access back |
