/**
 * Stands in for the program of any product, and for Agent Access and Kit. It writes into its home folder what it was
 * given and what happens to it, answers at its port, and takes a moment to stop. Files there change what it does:
 * `breaks-tables` ends it at once, `waits-tables` keeps it from answering, and `deaf-tables` from stopping, with a program that it started.
 */
import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, relative } from "node:path";
import { pretendAccess } from "../access.ts";

const { env } = process;
const home = env.HOME ?? "";
const entry = process.argv[1] ?? "";
const [, sdk = ""] = /agent-(\w+)(?:-sdk)?\//.exec(entry.slice(entry.lastIndexOf("/sdks/"))) ?? [];
const name = entry.endsWith("vite.js") ? "harness-chat" : sdk;
const note = (what: string) => appendFileSync(join(home, "journal"), `${what} ${name}\n`);
const isThere = (file: string) => existsSync(join(home, file));

mkdirSync(join(home, "given"), { recursive: true });
if (env.DATA_DIR) mkdirSync(env.DATA_DIR, { recursive: true });
const given = {
  args: process.argv.slice(1).map((one) => relative(home, one) || one),
  cwd: relative(home, process.cwd()),
  env: Object.fromEntries(
    // Of macOS, and of the shell that stands in for Bun.
    Object.entries(env).filter(([one]) => !/^(__CF|PWD$|SHLVL$|_$|OLDPWD$)/.test(one)),
  ),
};
writeFileSync(join(home, "given", `${name}.json`), JSON.stringify(given));
note("start");
// Whatever happens in a test, nothing of it goes on after its folder is gone.
setInterval(() => existsSync(home) || process.exit(1), 1000).unref();
if (isThere(`breaks-${name}`)) process.exit(3);
if (isThere(`deaf-${name}`)) {
  const deaf = `process.on("SIGTERM", () => {}); setInterval(() => require("fs").existsSync(${JSON.stringify(home)}) || process.exit(), 1000);`;
  const { pid } = spawn(process.execPath, ["-e", deaf], { stdio: "ignore" });
  writeFileSync(join(home, `child-${name}`), String(pid));
}
process.on("SIGTERM", () => {
  note("stop");
  if (isThere(`deaf-${name}`)) return;
  setTimeout(() => {
    note("ended");
    process.exit(0);
  }, 150);
});
console.log(`${name} began, with ${env.OWNER_KEY ?? "no key"}`);

const origin = entry.endsWith("vite.js") ? env.ORIGIN : undefined;
const port = Number(origin ? new URL(origin).port : (env.OFFICE_PORT ?? env.PORT));
if (isThere(`waits-${name}`)) setInterval(() => {}, 1000);
else if (name === "access")
  await pretendAccess({
    ...{ port, file: join(env.DATA_DIR ?? "", "state.json") },
    onForm: (form) => appendFileSync(join(home, "forms"), `${form}\n`),
  });
else
  createServer((request, response) => {
    const { url = "/", headers } = request;
    if (url === "/page")
      response.writeHead(200, [
        ...["content-type", "text/html", "x-frame-options", "DENY", "set-cookie", "a=1"],
        ...["set-cookie", "b=2", "content-security-policy", "img-src *; frame-ancestors 'none'"],
      ]);
    if (url === "/live") {
      response.write("first ");
      request.once("close", () => note("left"));
      return;
    }
    if (url.startsWith("/v1/brains")) response.end('{"brain":{"id":"b_1"}}');
    else if (url === "/echo") {
      response.write(JSON.stringify(headers));
      request.pipe(response);
    } else response.end("fine");
  })
    .on("upgrade", (request, socket, head) => {
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nupgrade: ${request.headers.upgrade}\r\n\r\n`,
      );
      socket.write(head);
      socket.pipe(socket);
    })
    .listen(port, "127.0.0.1");
