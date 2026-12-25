# Run the demo

The demo starts all nine SDKs on your computer, signs you in once, and takes an annual report through all of them. It takes about ten minutes, most of it waiting for downloads.

## What you need

| | Why | Check |
| --- | --- | --- |
| [Node](https://nodejs.org) 22.19 or later | runs almost everything | `node --version` |
| [pnpm](https://pnpm.io) 10 | installs packages. `corepack enable` gives you one | `pnpm --version` |
| [Docker](https://www.docker.com), running | Office's database, and Doc Parser | `docker info` |
| About 8 GB of free memory | mostly for Doc Parser | |

You do **not** need an AI key. Without one, everything works except the chat and the last step of the tour.

## 1. Get it

```sh
git clone https://github.com/levanify/agent-kit-demo-app.git
cd agent-kit-demo-app
```

The nine SDKs are Git submodules in `sdks/`. The next command fetches them.

## 2. Set it up

```sh
pnpm install
pnpm run setup
pnpm run build
```

Write `pnpm run setup`: plain `pnpm setup` is a command of pnpm itself. This installs and builds the nine SDKs, side by side. It takes a minute or two.

## 3. Start it

```sh
pnpm start
```

The first start also downloads the Doc Parser image, which has several gigabytes. The app opens before that is done, and says when Doc Parser is ready.

At the end you see something like this:

```txt
Open http://localhost:5200

  You       Mia Holm, who runs it. Choose "owner key" and enter:  f8c5…
  Ben Aas   a colleague, in another browser:  ben@halden.example  b648…

Stop with Ctrl+C.
```

## 4. Sign in and take the tour

1. Open [localhost:5200](http://localhost:5200).
2. Choose **I run this server** and paste the owner key. You are Mia Holm of Halden Capital, a made-up investment firm.
3. Choose **Take the tour**, and press **Run the analysis**.

Each step turns green when its result has been read back and checked. Choose a step to see what it made, and press **Open the model**, **Open the board** and so on to work in it. [The tour](./tour) explains every step.

## 5. Add a model (optional)

Choose **Your kit** and save a key for Claude, GPT or Gemini. It is encrypted, and only you use it.

To pay for everybody who signs in, put keys in `.env` and start again:

```sh
cp .env.example .env
```

```sh
ANTHROPIC_API_KEY=…
OPENAI_API_KEY=…
GEMINI_API_KEY=…
```

The chat can now work in all products for you. It asks before each thing it does.

::: tip Gemini needs one more step
Install the program it runs in: `cd sdks/agent-harness-sdk && pnpm install-antigravity`
:::

## Stop, and start over

| | |
| --- | --- |
| Stop | Ctrl+C. Everything you made is kept |
| Start again | `pnpm start`. A few seconds this time |
| Delete all data | `pnpm run reset`. It removes the `data` folder and the demo's own containers |

Something in the way? See [When something goes wrong](/integrate/troubleshooting).

## Next

- [Take the tour](./tour) to see what each SDK does with the report.
- [Set up your own](./set-up) with your agent, and connect your app.
- [Choose your SDKs](./choose) for your own app.
- [Put them together](/integrate/how-it-fits) step by step.
