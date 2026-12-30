# Set up Agent Kit: a guide for agents

You are an AI agent, and somebody asked you to set up Agent Kit for them. Follow this from top to bottom. A setup program does most of the work. Your part is to ask what they want, run it, and connect their app.

Agent Kit connects selected products over MCP. Access handles identity and consent. Each client authorizes once for the selected organization. Personal Memory needs explicit consent.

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
| `crm` | customer records and deals. Requires repository access and explicit workspace membership |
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

They need Node 24.15 or later, pnpm 10 and Git, on macOS, Linux or WSL. The program says if something is missing.

## 2. Get the setup program

Put it beside their project and not inside it:

```sh
git clone --depth 1 https://github.com/levanify/agent-kit-demo-app.git ../agent-kit-demo-app
pnpm --dir ../agent-kit-demo-app install
git clone --depth 1 https://github.com/levanify/agent-kit-docs.git ../agent-kit-docs
```

Do not use `create-agent-kit` from npm. That is somebody else's package.

All documentation is now on this computer, in `../agent-kit-docs`.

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
- It ends with "Everything is started." and the address of each product. A line that begins with `!` says what did not start, and why.

Run it again at any time. It changes only what differs:

| To | Run `pnpm --dir ../agent-kit-demo-app run kit <folder>` with |
| --- | --- |
| Start it again | `--background` |
| Stop it | `--stop` |
| Add products | `--stop` first, then `--add office,sites --background` |
| Connect an app later | `--stop` first, then `--app "Name=address" --app-env <file> --background` |

**For the chat**, the person puts one key in `<folder>/.env`, as `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY`. Then stop and start it. With an Anthropic key, Brain and Memory use a small Claude model to sort what they are given. Say so.

## 3b. Or connect products on a server

Agent Access must run there already: `../agent-kit-docs/integrate/deploy.md`. The person puts its owner key in the variable `AGENT_ACCESS_OWNER_KEY` where you run commands. For one managed endpoint, set `KIT_ORIGIN` to the public HTTPS origin of Agent Kit. Omitting this setting in server mode registers products for direct connections.

```sh
pnpm --dir ../agent-kit-demo-app run kit "$(cd .. && pwd)/agent-kit" \
  --organization "Acme Bikes" --products tables,brain --name "Mia Holm" --email mia@example.com \
  --access https://access.example.com \
  --addresses tables=https://tables.example.com,brain=https://brain.example.com
```

The command writes `settings/<product>.env` for each product. Deploy each file to the corresponding server and keep it private. In managed mode, apply `settings/access-policy.env` to Access and `settings/kit.env` to the gateway. Check existing organization grants before replacing a shared policy. Reload Access first. Each client uses `$KIT_ORIGIN/mcp`. Verify discovery and a read as the intended user before enabling writes. The command does not start the servers.

Keep `.agent-kit` and the gateway reference key in a secure backup. Removing the original key during a rotation invalidates existing cross-product links. A task link grants no right to read the target.

## 4. Connect their app

The program has told Agent Access about the app and written `AGENT_ACCESS_URL`, `AGENT_ACCESS_ID` and `AGENT_ACCESS_SECRET` to its settings file. The code is yours to write.

**A server in JavaScript or TypeScript.** The client is not on npm yet, so pack it. The file belongs in their repository, so tell them to commit it:

```sh
mkdir -p vendor
pnpm --dir ../agent-kit/.agent-kit/sdks/agent-access-sdk --filter @agent-access/client pack --pack-destination "$PWD/vendor"
```

Install the `.tgz` with the package manager of their project. Then follow the way their app is built, with these:

- `../agent-kit-docs/examples/app/server.js`: a whole app with sign-in and a button that works in Tables. It shows how to use the client with Node's own server or Express
- `../agent-kit-docs/examples/app/products.js`: copy this to work in the products for a person
- `../agent-kit-docs/integrate/your-app.md`: the same, explained. You have installed the client already
- `../agent-kit-docs/sdks/<id>.md` for each product, and `reference/tools.md` there for every tool that agents have
- `../agent-kit/.agent-kit/sdks/agent-access-sdk/docs/connect.md`: only if their app has items that people share with each other

**Another language, or an app that signs people in with OpenID Connect already.** Agent Access is an OpenID Connect provider. The issuer is `AGENT_ACCESS_URL`, with the id and secret above. The address to come back to is the app's address with `/access/callback`.

Keep their present sign-in until they say it can go. People who sign in with Agent Access have other ids than before.

**If agents should reach the app too**, add `"agents": "http://localhost:3000/mcp"` to `app` in `agent-kit.json`, and start it again.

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
- To let the chat or their app work in the products, they press **Allow** for each. In the chat that is under **Keys and connections**.
- `agent-kit.json` holds what they chose, without secrets. A teammate with that file gets the same setup.
- How to stop it and start it again.

## If something goes wrong

- Each product writes to `<folder>/.agent-kit/logs/<product>.log`.
- **"Something else already answers"**: another program uses that port. Stop it, or change the port of that product in `agent-kit.json` and start again.
- More in `../agent-kit-docs/integrate/troubleshooting.md`.
- If a product itself is broken, say so with the lines from its log. Do not change the code in `.agent-kit/sdks`: it is replaced with the next version.
