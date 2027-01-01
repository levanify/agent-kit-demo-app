# Set up Agent Kit: a guide for agents

You are an AI agent, and somebody asked you to set up Agent Kit for them. Follow this from top to bottom. A setup program does most of the work. Your part is to ask what they want, run it, and connect their app.

Agents reach all products through one MCP address, that of Agent Kit. Agent Access signs people in and says who may use which product. Each person allows an agent once. Memory is personal and is allowed separately.

| Id | For |
| --- | --- |
| `tables` | records, views, forms and workflows |
| `office` | spreadsheets, documents and slides. Needs Docker and tar |
| `whiteboard` | boards to draw on together |
| `sites` | small websites with their own data |
| `brain` | what a team knows, with sources |
| `memory` | what agents should remember about each person |
| `kanban` | projects, tasks and links to other products |
| `video` | video projects and review timelines |
| `crm` | people, companies, deals and follow-ups |
| `harness` | a chat with Claude, GPT or Gemini that can use the others |
| `doc-parser` | turns PDFs, scans and Office files into text. Needs Docker, 8 GB of memory and several gigabytes of downloads |

## Rules

- **Never show a secret** in the chat, in a log or in a commit. The program writes secrets to files. Say where a file is, and do not read it out.
- **Never ask for a key in the chat.** Ask the person to put it in the file themselves.
- **Never say yes for the person.** When a page asks "Allow this app to work for you", they decide, in their own browser.
- **Do not delete `.agent-kit`** or use `--replace-secrets` unless the person agrees. The first holds all their data. The second stops products that use the old secret.
- **Do not install Docker or Node yourself** without asking.

## 1. Ask

Look at the project first, so that you only ask what you cannot find out. Then ask, in one message:

1. Which products they want. Suggest two or three that fit their project.
2. What their company or team is called.
3. Their name and email address, for the account that runs Agent Access. It stays in their own database.
4. Whether it should run on this computer or connect products on a server. If they do not know: this computer.
5. If there is an app in this folder: whether to connect it, so that people sign in to it with the same account.

They need Node 26 or later, pnpm 10 and Git, on macOS, Linux or WSL. The program says if something is missing.

## 2. Get the setup program

Put it beside their project and not inside it:

```sh
git clone --depth 1 https://github.com/levanify/agent-kit-demo-app.git ../agent-kit-demo-app
pnpm --dir ../agent-kit-demo-app install
git clone --depth 1 --filter=blob:none --sparse https://github.com/levanify/agent-kit-docs.git ../agent-kit-docs
git -C ../agent-kit-docs sparse-checkout set examples integrate reference sdks start
```

Do not use `create-agent-kit` from npm. That is somebody else's package.

All documentation is now on this computer, in `../agent-kit-docs`, without its film and pictures.

## 3. Run it on this computer

```sh
pnpm --dir ../agent-kit-demo-app run kit "$(cd .. && pwd)/agent-kit" \
  --organization "Acme Bikes" --products tables,memory,harness \
  --name "Mia Holm" --email mia@example.com \
  --app "Shop=http://localhost:3000" --app-env "$PWD/.env" \
  --background
```

- Leave out `--app` and `--app-env` if there is no app to connect. `--app` is its name and the address where people open it, without a path.
- `--app-env` is the file that their app reads its settings from. Three are added, and the others stay. **Check that Git ignores this file**, and that the app loads it: plain Node does with `node --env-file-if-exists=.env server.js`.
- Give full paths. The first time takes one to three minutes, so allow your command five.
- It ends with the address of each product and "Everything is started." If a product did not start, it says for example "Started, except Tables." instead, and the exit code is 1. A line that begins with `!` says why. The others run.

Run it again at any time. It changes only what differs:

| To | Run `pnpm --dir ../agent-kit-demo-app run kit <folder>` with |
| --- | --- |
| Start it again, or use what you changed in `agent-kit.json` | `--background` |
| Stop it | `--stop` |
| Add products while it runs | `--add office,sites` |
| Take products out while it runs. Their data stays | `--remove office` |
| Connect an app later | `--app "Name=address" --app-env <file>` |

**For the chat**, the person puts one key in `<folder>/.env`, as `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY`. Then use `--stop`, and `--background`. With an Anthropic key, Brain and Memory use a small Claude model to sort what they are given. Say so.

## 3b. Or connect products on a server

Agent Access must run there already: `../agent-kit-docs/integrate/deploy.md`. The person puts its owner key in the variable `AGENT_ACCESS_OWNER_KEY` where you run commands. Set `KIT_ORIGIN` to the public address of Agent Kit, such as `https://kit.example.com`. Without it, the products are connected and Agent Kit is left out.

```sh
pnpm --dir ../agent-kit-demo-app run kit "$(cd .. && pwd)/agent-kit" \
  --organization "Acme Bikes" --products tables,brain --name "Mia Holm" --email mia@example.com \
  --access https://access.example.com \
  --addresses tables=https://tables.example.com,brain=https://brain.example.com
```

It writes `settings/<product>.env` for each product, and `settings/kit.env` for Agent Kit. Put each file on its own server and nowhere else. The program does not start the servers. It tells Agent Access which products everybody in the organization may use through Agent Kit. An admin can change that on the page **Products** there, and nothing has to be started again. Agents connect to `$KIT_ORIGIN/mcp`.

Agent Access should be 0.5.1 or later, because that version repairs a security fault. It has to be 0.3 at least, and must not have `KIT_POLICY` in its settings.

Keep a copy of `.agent-kit`. It holds the key for links between products, and without it those links stop working.

## 4. Connect their app

The program has told Agent Access about the app and written `AGENT_ACCESS_URL`, `AGENT_ACCESS_ID` and `AGENT_ACCESS_SECRET` to its settings file. The code is yours to write.

**A server in JavaScript or TypeScript.** The client is not on npm yet, so pack it. The file belongs in their repository, so tell them to commit it:

```sh
mkdir -p vendor
pnpm --dir ../agent-kit/.agent-kit/sdks/agent-access-sdk --filter @agent-access/client pack --pack-destination "$PWD/vendor"
```

Install the file with the package manager of their project, and `effect` beside it. The client needs exactly this version, and does not start without it. With npm:

```sh
npm install --save-exact effect@4.2.3 ./vendor/agent-access-client-*.tgz
```

pnpm has `pnpm add --save-exact` for the same. Their own code does not have to use `effect`. Then follow the way their app is built, with these:

- `../agent-kit-docs/examples/app/server.js`: a whole app with sign-in and a button that works in Tables. It shows how to use the client with Node's own server or Express
- `../agent-kit-docs/examples/app/products.js`: copy this to work in the products for a person
- `../agent-kit-docs/integrate/your-app.md`: the same, explained. You have installed the client already
- `../agent-kit-docs/sdks/<id>.md` for each product, and `../agent-kit-docs/reference/sdks/<id>.md` for every tool that agents have
- `../agent-kit/.agent-kit/sdks/agent-access-sdk/docs/connect.md`: only if their app has items that people share with each other

**A link to what the app made** goes through the sign-in of the product. Whoever is signed in to Agent Access then sees it at once, and not a page to sign in. For the address `http://localhost:4500/#a_9b88`, that is `http://localhost:4500/access/signin?return=%2F%23a_9b88`: the path and what follows it, encoded.

**Another language, or an app that signs people in with OpenID Connect already.** Agent Access is an OpenID Connect provider. The issuer is `AGENT_ACCESS_URL`, with the id and secret above. The address to come back to is the app's address with `/access/callback`.

Keep their present sign-in until they say it can go. People who sign in with Agent Access have other ids than before.

**If agents should reach the app too**, add `"agents": "http://localhost:3000/mcp"` to `app` in `agent-kit.json`, and run it again with `--background`.

## 5. Check

1. Each address answers: `curl -s -o /dev/null -w '%{http_code}' <address>` gives less than 400.
2. The app sends people to Agent Access: open `/access/signin` of the app without following it. The `location` begins with the address of Agent Access.
3. The tests of their project still pass.

You cannot check signing in, because that needs the owner key. Ask the person to do this:

1. Open the app and sign in.
2. Use what you built. The first time, they are asked whether the app may work in that product, and press **Allow**.
3. Use it again, and look at the result in the product.

## 6. Tell the person

- The address of each product, and what you changed in their app.
- How to sign in the first time: open any product, choose **I run this server**, and paste the key from `<folder>/.agent-kit/secrets/owner-key`. After that they press **Sign in** once in each other product, and need no password or key.
- How to connect their agent, with the commands below. In their browser they choose the products, and press **Allow**.
- To let the chat or their app work in the products, they press **Allow**. In the chat that is under **Keys and connections**.
- `agent-kit.json` holds what they chose, without secrets. A teammate with that file gets the same setup.
- How to stop it and start it again.

These connect Claude Code and Codex. If another address was printed as **For agents**, use that one:

```sh
claude mcp add --scope user --transport http agent-kit http://localhost:4600/mcp
claude mcp login agent-kit

codex mcp add agent-kit --url http://localhost:4600/mcp
codex mcp login agent-kit
```

`--scope user` is for all folders. Without it, only the folder where they run the command has it. In a conversation that is open already, they start a new one to see the products.

## If something goes wrong

- Each product writes to `<folder>/.agent-kit/logs/<product>.log`.
- **"Something else already answers"**: another program uses that port. Stop it, or change the port of that product in `agent-kit.json`. Then run the setup program with `--background` again, also while the other products run.
- More in `../agent-kit-docs/integrate/troubleshooting.md`.
- If a product itself is broken, say so with the lines from its log. Do not change the code in `.agent-kit/sdks`: it is replaced with the next version.
