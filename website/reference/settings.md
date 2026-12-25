# Settings and ports

## Who comes in

The same in Tables, Whiteboard, Office, Sites, Brain, Memory and Harness. Set **exactly one** of these:

| Settings | For |
| --- | --- |
| `AGENT_ACCESS_URL`, `AGENT_ACCESS_ID`, `AGENT_ACCESS_SECRET` | A team. [How](/integrate/sign-in) |
| `HOST_APP_URL`, `HOST_APP_SECRET` | The people of your own app. [How](/sdks/access#use-the-sign-in-you-have) |
| `OWNER_KEY` | You alone |

On your own computer you can set none. The product then makes an owner key and prints it.

## Ports

| | Alone | In the demo |
| --- | --- | --- |
| The demo app | | 5200 |
| Access | 8788 | 5210 |
| Office | 4100 | 5201 |
| Sites | 8787 | 5202 |
| Tables | 4500 | 5203 |
| Whiteboard | 4400 | 5204 |
| Brain | 4747 | 5205 |
| Memory | 7490 | 5206 |
| Harness | 4700, and 4710 for its chat | inside the demo app |
| Doc Parser | 5001 | 5221 |
| Office's Postgres | 55432 | 5220 |

In the demo, 5211 to 5216 are the products behind their proxies. Do not open those yourself.

## Its own address

Every product has to know the address that people type. The setting has another name in each:

| Product | Setting |
| --- | --- |
| Access, Sites | `APP_ORIGIN` |
| Tables, Whiteboard, Harness | `ORIGIN` |
| Office | `OFFICE_ADDRESS` |
| Brain | `AGENT_BRAIN_ORIGIN` |
| Memory | `AGENT_MEMORY_ORIGIN` |

## Where data is kept

| Product | Setting | Without it |
| --- | --- | --- |
| Access, Sites | `DATABASE_URL`, `DATA_DIR` | SQLite |
| Tables, Whiteboard | `DATABASE` | SQLite in `.local` |
| Office | `OFFICE_DATABASE`, `OFFICE_FILES` | Postgres in Docker |
| Brain | `AGENT_BRAIN_DB` | A folder in your home |
| Memory | `AGENT_MEMORY_DATABASE_URL`, `AGENT_MEMORY_HOME` | `~/.agent-memory` |
| Harness | `HARNESS_DATA_DIR` | `.data` |

## Is it up?

| Product | Ask |
| --- | --- |
| Access | `/healthz`, and `/readyz` with its database |
| Tables, Whiteboard, Sites, Memory | `/healthz` |
| Doc Parser | `/ready` |
| Office, Brain | `/`, the page itself |

## Settings of the demo

All are optional, and go in `.env`.

| Setting | |
| --- | --- |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` | Models for the chat. With the first, Brain and Memory also organise |
| `ANTHROPIC_URL` | A gateway for Claude, for the chat only |
| `DOC_PARSER_URL`, `DOC_PARSER_KEY` | A Doc Parser that runs already |
| `OFFICE_DATABASE`, `OFFICE_DATABASE_PASSWORD` | A Postgres 16 of your own |
| `DEMO_PORT` | 5200. The other ports follow it. Set it in the shell |
| `DEMO_DATA` | `data`. Set it in the shell |
