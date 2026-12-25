# Doc Parser

Turns files into text that a model or a search can use: PDFs with their layout, tables, scans, photos of documents, Office files. [Docling](https://docling.ai) does the reading, on your own machine.

[Source](https://github.com/levanify/agent-doc-parser-sdk) · Docker, about 8 GB of memory · port 5001

**Use it when** people give you files and you need what is in them. It keeps nothing.

## Start it

```sh
git clone https://github.com/levanify/agent-doc-parser-sdk.git
cd agent-doc-parser-sdk
echo "DOC_PARSER_KEY=$(openssl rand -hex 24)" > .env
docker compose up -d
```

The first start downloads several gigabytes. It is ready when this says so:

```sh
curl http://localhost:5001/ready
```

::: details Without Docker, or when the image cannot be downloaded
The service is `docling-serve`, which is also a Python package. We ran the demo with it this way:

```sh
python3 -m venv venv
venv/bin/pip install docling-serve==1.43.0
DOCLING_SERVE_API_KEY=$DOC_PARSER_KEY DOCLING_SERVE_ALLOWED_SOURCE_TYPES=file \
  venv/bin/docling-serve run --host 127.0.0.1 --port 5001
```

It takes about 7 GB of disk. If the download of models stops, `HF_HUB_DISABLE_XET=1` uses plain HTTPS. You lose the closed network and the queue that the containers give you, so do not use it for files from strangers.
:::

## Use it

```ts
import { docParser, DocParserError } from "@agent-doc-parser/client";

const parser = docParser({ url: "http://localhost:5001", key: process.env.DOC_PARSER_KEY });

if (parser.reads("quote.pdf")) {
  const { text, pages, missing } = await parser.parse("quote.pdf", bytes);
}
```

| Field | |
| --- | --- |
| `text` | Markdown, with tables as tables |
| `pages` | The same, page by page. Null for formats without pages |
| `missing` | Why a part could not be read |

This is what the demo gets from its PDF:

```md
| Item | Quantity | Unit price | Amount |
| - | - | - | - |
| Fjord battery pack | 120 | 345.00 | 41,400.00 |
| Cargo box, birch | 60 | 118.50 | 7,110.00 |

Total: 54,720.00 EUR
```

For scans in other languages, pass `languages: ["en", "zh-Hans"]`.

### When it fails

The client waits its turn and tries again by itself, for up to an hour (`timeoutMs`). Then it throws a `DocParserError` with a `code`:

| `code` | Whose fault | Do this |
| --- | --- | --- |
| `unreadable` | The file | Keep the file and note why. It will fail again |
| `unavailable` | The service | Keep the file and try later. It may still be loading its models |
| `refused` | The settings | Correct the key or the address |

## With Brain

Brain does not read scans, pictures or spreadsheets. Read them here first, and feed the text:

```ts
const { text } = await parser.parse(name, bytes);
await products.http("brain", `/brains/${brain}/feed`, { key: name, kind: "document", title: name, text });
```

## More files at a time

```sh
docker compose up -d --scale worker=4
```

One worker reads one file at a time, and took about 1.4 seconds for a page on 4 shared cores. For 10,000 pages an hour that is about 4 workers. There is a setup for Kubernetes, which can add workers when files wait.

## Settings

| Setting | Default |
| --- | --- |
| `DOC_PARSER_KEY` | needed. What clients send |
| `DOC_PARSER_WORKERS` | 1 |
| `DOC_PARSER_WORKER_CPUS` | 4 |
| `DOC_PARSER_WORKER_MEMORY` | `6g` |
| `DOC_PARSER_QUEUE_MEMORY` | `2gb`. Room for about 800 MB of waiting files |
| `DOC_PARSER_MAX_BYTES` | 200 MB |
| `DOC_PARSER_MAX_SECONDS` | 7200 |

[Running it yourself](https://github.com/levanify/agent-doc-parser-sdk/blob/main/docs/self-hosting.md) has measurements, and what happens when something fails.

## Limits

- One key for everybody. Do not put it on the internet.
- No web page and no MCP. It is for your server.
- No people, so Access has nothing to do here.
