# When something goes wrong

## Starting the demo

| You see | Do this |
| --- | --- |
| `Something else already answers at …` | The demo is open twice, or another program has the port. Stop it, or start on other ports: `DEMO_PORT=5300 pnpm start` |
| `pnpm setup` changes your shell and builds nothing | Use `pnpm run setup`. The short form is a command of pnpm itself |
| Office is not running | Docker has to be running. See `data/logs/office.log` |
| Office cannot sign in to its database | The `data` folder was deleted by hand while the container stayed. `pnpm run reset` removes both |
| Doc Parser is not ready | The first start downloads several gigabytes and then loads models. Watch it with `docker ps`. On a computer without enough memory, use one elsewhere: `DOC_PARSER_URL` and `DOC_PARSER_KEY` in `.env` |
| The last step says it needs a model | Put a key in `.env` and start again |

Each product writes to its own file in `data/logs`.

## Signing in

| You see | Why |
| --- | --- |
| You sign in, and are asked again | The address in the browser is not the one in the product's settings. `localhost` and `127.0.0.1` are different |
| Access says that the address is not known | The sign-in address must end in `/access/callback` and be exactly the same as what was connected. `pnpm agent-access list` shows it, and `update` changes it |
| The product does not start: more than one kind of sign-in | Set only one of `AGENT_ACCESS_…`, `HOST_APP_…` and `OWNER_KEY` |
| Your old files are gone after you changed the sign-in | People have other IDs now. Change back to see them |
| Signing out is refused | Your page sends `Referrer-Policy: no-referrer`. Use `same-origin` |
| In Docker, a product cannot reach Access | There, `localhost` is the container itself. Use an address that both can reach |

## Agents and passes

| You see | Why |
| --- | --- |
| `people.passes.get` gives `null` | The person has not allowed your app in that product. Send them to `people.passes.page(…)` |
| Everything is empty for the agent | It was allowed for another organization, or for "Only me" |
| `403 An agent cannot make a brain` | Only a person can. Make it in Brain's own page, then share it |
| An agent cannot publish a site | Sites was connected without `--scopes read,write,publish`, or the person did not allow it |
| The model does not see your products | Name them in Harness's `HARNESS_TRUSTED_HOSTS`, as `localhost:4500` |
| `404` for something that you know is there | It is not shared with this person. Products do not say more, on purpose |

## Things that surprise people

**Memory says "Nothing remembered yet", but your agent saved something.** A person has one memory of their own and one in each organization. The page opens on **Only me**. Choose the organization at the top right.

**Tables shows 119 where you wrote 118.50.** The number is right, and shown without decimals. Set `decimals: 2` on the field, or `format: "money"`.

**An Office column is very narrow.** `setSize` counts in points, and not in characters as Excel does. `"size": "fit"` fits a column to what was typed in it. For formulas that you write in the same request, give points, such as 80.

**A change is refused because something changed.** Somebody edited the same place since you read it. Read again, and send the change with the new `revision`.

**A product stays empty in a frame.** See [the rules for frames](./embed#a-frame).

## Still stuck?

See [known issues](/project/issues-and-ideas), or open an issue in the repository of the SDK, with the lines from its log.
