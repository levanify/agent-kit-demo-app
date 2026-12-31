/** A person in front of a browser, for what only a person can do. */
type Form = Record<string, string | readonly string[]>;
/** A browser that only knows cookies and forms. */
export class Visitor {
  readonly #cookies = new Map<string, string>();
  readonly #access: string;
  /** `access`: the Agent Access where this person signs in. */
  constructor(access: string) {
    this.#access = access;
  }

  async send(address: string, init: RequestInit = {}): Promise<Response> {
    const url = new URL(address, this.#access);
    const headers = new Headers(init.headers);
    headers.set("cookie", [...this.#cookies].map(([name, value]) => `${name}=${value}`).join("; "));
    const response = await fetch(url, { ...init, headers, redirect: "manual" });
    for (const line of response.headers.getSetCookie()) {
      const [, name = "", value = ""] = /^([^=]+)=([^;]*)/.exec(line) ?? [];
      if (/max-age=0/i.test(line)) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
    return response;
  }
  /** Follows redirects, on any of our servers. Cookies of localhost are shared by all ports. */
  async open(address: string): Promise<Response> {
    let url = new URL(address, this.#access);
    for (let step = 0; step < 10; step++) {
      const response = await this.send(url.href);
      // To a program, Agent Access names the next address in JSON.
      const isJson = response.headers.get("content-type")?.startsWith("application/json");
      const said = isJson ? await response.clone().json() : undefined;
      const next = response.headers.get("location") ?? (said?.redirect ? said.url : undefined);
      if (!next) return response;
      url = new URL(next, url);
    }
    throw new Error(`${address} leads in circles.`);
  }
  async submit(path: string, form: Form): Promise<Response> {
    const pairs = Object.entries(form).flatMap(([name, value]) =>
      [value].flat().map((one): [string, string] => [name, one]),
    );
    const response = await this.send(path, {
      method: "POST",
      body: new URLSearchParams(pairs),
      headers: { origin: this.#access },
    });
    if (response.status >= 400) {
      const why = /class="failed"[^>]*>([^<]+)</.exec(await response.text())?.[1];
      throw new Error(`Agent Access refused ${path}: ${why ?? response.status}`);
    }
    return response;
  }
}

export async function signInAsOperator(
  access: string,
  ownerKey: string,
  who?: { name: string; email: string },
): Promise<Visitor> {
  const visitor = new Visitor(access);
  await visitor.submit("/signin", {
    with: "owner-key",
    key: ownerKey,
    return: "/",
    ...who,
  });
  return visitor;
}
