# 4. Show products in your app

There are three ways. Start with a link, and use the others when you need them.

| | Good for | What it takes |
| --- | --- | --- |
| **A link** | Most apps | Nothing. The person is signed in there already |
| **A frame** | One window with everything, as in the demo | A small proxy in front of each product |
| **A React component** | An editor that is part of your page | React, and a server at the same address or for your own app |

## A link

Every product gives you the address of what you made: `address` in Tables and Whiteboard, `url` in Office and Sites. To make sure that somebody is signed in when they arrive, go through the sign-in:

```txt
http://localhost:4500/access/signin?return=/%23a_9b88…
```

Whoever is signed in to Access already goes straight to the base. Encode the `#` as `%23`.

## A frame

::: warning Products refuse to be shown in a frame
They send `frame-ancestors`, which tells the browser so. It protects people from pages that trick them into clicking. There is no setting to allow your app yet.
:::

The demo puts a small proxy in front of each product, which changes that one header so that only your app may show it. [`server/proxy.ts`](https://github.com/levanify/agent-kit-demo-app/blob/main/server/proxy.ts) is about 90 lines and passes WebSockets on. With nginx it looks like this. We have not tried this one:

```nginx
location / {
  proxy_pass http://127.0.0.1:4500;
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
  proxy_hide_header X-Frame-Options;
  # Keep the rest of the product's policy if your proxy can edit headers.
  proxy_hide_header Content-Security-Policy;
  add_header Content-Security-Policy "frame-ancestors 'self' https://app.example.com" always;
}
```

Then:

```html
<iframe title="Tables" src="https://tables.example.com/access/signin?return=%2F%23a_9b88…"></iframe>
```

Two rules make sign-in work inside a frame:

1. **Same site.** Your app, Access and the products must be below one domain, such as `app.example.com` and `tables.example.com`. Browsers do not send cookies to a frame from another site. On your computer, `localhost` with different ports counts as one site. `localhost` and `127.0.0.1` do not.
2. **The product knows its outside address.** Set `ORIGIN`, or [its own name for it](/reference/settings), to the address of the proxy.

## A React component

| Package | Component | Without a server | With one |
| --- | --- | --- | --- |
| `@agent-tables/react` | `BaseEditor` | `MemoryBase` | `LiveBase` |
| `@agent-whiteboard/react` | `BoardEditor` | `MemoryBoard` | `LiveBoard` |
| `@office/react` | the workspace | | your Office server |

```tsx
import { BaseEditor, MemoryBase } from "@agent-tables/react";
import "@agent-tables/react/editor.css";

const base = new MemoryBase();
export const Tables = () => <BaseEditor host={base} />;
```

`LiveBoard` works only on a page from the same address as its server, because the server refuses changes from other pages. Office lets you name your pages in `OFFICE_OTHER_ADDRESSES`. Its [guide](https://github.com/levanify/agent-office-sdk/blob/main/docs/guide/put-it-in-your-app.md) builds a whole example, for an app that has its own sign-in.

The packages are not on npm. Use them from a checkout.
