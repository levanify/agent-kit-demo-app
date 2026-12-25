# The setup of Agent Kit

Asks a few questions, then gets the products you want, connects them to one sign-in and starts them.

Most people let [their agent](../SETUP.md) use it. By yourself, from a checkout of this repository:

```sh
pnpm install
pnpm run kit ../agent-kit
```

`pnpm run kit --help` lists everything it can do without questions. Run it again in the same folder to start, or to add products.

It is not on npm yet. `create-agent-kit` there belongs to somebody else. This one is made to be published as `@levanify/create-agent-kit`, and then `npm create @levanify/agent-kit` does the same: `pnpm run kit:build`, then `npm publish --access public` in this folder.

`src/sdks.ts` names the commit of each SDK. A test checks that they are the same as the submodules in `sdks/`.
