/**
 * The proxy in front of each product. Every one of them refuses to be shown in a frame, and has no
 * setting for it. This passes everything on as it is, and changes one thing: this app may frame its pages.
 */
import http from "node:http";
import net from "node:net";
import { Effect } from "effect";
import { Stop } from "../kit/src/stop.ts";

/** Only `frame-ancestors` changes, and only to let in one more address. */
export function framedBy(app: string, headers: http.IncomingHttpHeaders): http.IncomingHttpHeaders {
  const isPage = String(headers["content-type"] ?? "").startsWith("text/html");
  const isRedirect = headers.location !== undefined;
  if (!isPage && !isRedirect) return headers;
  const { "x-frame-options": _, "content-security-policy": policy, ...rest } = headers;
  const parts = String(policy ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith("frame-ancestors"));
  return {
    ...rest,
    "content-security-policy": [...parts, `frame-ancestors 'self' ${app}`].join("; "),
  };
}

function proxyTo(inside: number, app: string): http.Server {
  const server = http.createServer((request, response) => {
    const { method, url, headers } = request;
    const onward = http.request(
      { host: "127.0.0.1", port: inside, method, path: url, headers },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, framedBy(app, answer.headers));
        answer.pipe(response);
        answer.once("error", () => response.destroy());
      },
    );
    onward.once("error", () => {
      if (response.headersSent) return void response.destroy();
      response.writeHead(502, { "content-type": "text/plain" }).end("This service is not running.");
    });
    // A live stream ends when its reader goes away.
    response.once("close", () => onward.destroy());
    request.pipe(onward);
  });
  server.keepAliveTimeout = 65_000;
  // WebSockets: the same bytes in both directions.
  server.on("upgrade", (request, socket, head) => {
    const onward = net.connect(inside, "127.0.0.1", () => {
      const lines = [`${request.method} ${request.url} HTTP/1.1`];
      for (let i = 0; i < request.rawHeaders.length; i += 2)
        lines.push(`${request.rawHeaders[i]}: ${request.rawHeaders[i + 1]}`);
      onward.write(`${lines.join("\r\n")}\r\n\r\n`);
      onward.write(head);
      socket.pipe(onward).pipe(socket);
    });
    onward.once("error", () => socket.destroy());
    socket.once("error", () => onward.destroy());
    // Such a connection is no request any more, so the server does not end it by itself.
    server.once("close", () => socket.destroy());
  });
  return server;
}

/** Ends with the scope, and so does everybody who still looks at the product. */
export const startProxy = (port: number, inside: number, app: string) =>
  Effect.acquireRelease(
    Effect.callback<http.Server, Stop>((resume) => {
      const server = proxyTo(inside, app);
      server.once("error", ({ message }) =>
        resume(new Stop({ reason: "port", message: `Port ${port} cannot be used: ${message}` })),
      );
      server.listen(port, "127.0.0.1", () => resume(Effect.succeed(server)));
    }),
    (server) =>
      Effect.sync(() => {
        server.close();
        server.closeAllConnections();
      }),
  );
