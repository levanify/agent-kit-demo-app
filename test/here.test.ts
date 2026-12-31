/** The setup program as a command, with stand-ins for what it starts. */
import assert from "node:assert/strict";
import { existsSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import manifest from "../kit/package.json" with { type: "json" };
import { pretendSetup } from "./pretend-setup.ts";
import { sameAsReleased } from "./released.ts";

const ALL = "office,sites,tables,whiteboard,brain,memory,video,kanban,crm,harness,doc-parser";
/** One product after the other, because several start and stop at the same time. */
const sorted = (lines: string[]) => [...lines].sort();

test("every program gets the settings of the released version, and nothing of others", (t) => {
  const setup = pretendSetup(t);
  setup.put(
    "kit/.env",
    "ANTHROPIC_API_KEY=key-a\nOPENAI_API_KEY=key-o\nGEMINI_API_KEY=key-g\nOTHER=x\n",
  );
  const { status, stdout, stderr } = setup.run(
    ...setup.first(ALL),
    ...["--app", "Shop=http://localhost:3000", "--app-env", "shop/.env", "--background"],
  );
  assert.equal(status, 0, stderr);
  const given = setup.given();
  assert.equal(JSON.stringify(given).includes("not for a product"), false);
  const path = `${join(setup.home, "bin")}:${process.env.PATH}`;
  for (const { env } of Object.values(given)) {
    assert.equal(env.PATH, path);
    delete env.PATH;
  }
  sameAsReleased("programs", JSON.parse(setup.named(JSON.stringify(given))));
  sameAsReleased("start", {
    stderr,
    // They are ready in any order, and Doc Parser takes as long as it takes.
    says: sorted(setup.named(stdout).split("\n")),
    docker: sorted(setup.named(setup.read("docker")).split("\n")),
  });
  for (const secret of readdirSync(join(setup.at, ".agent-kit/secrets"))) {
    const file = join(setup.at, ".agent-kit/secrets", secret);
    assert.equal(statSync(file).mode & 0o777, 0o600, secret);
    assert.equal((stdout + stderr).includes(setup.read(`kit/.agent-kit/secrets/${secret}`)), false);
  }
  for (const folder of ["secrets", "logs", "data/tables"])
    assert.equal(statSync(join(setup.at, ".agent-kit", folder)).mode & 0o777, 0o700, folder);
  assert.match(setup.read("kit/.agent-kit/logs/access.log"), /began, with \(hidden\)/);
  sameAsReleased("files", {
    ignored: setup.read("kit/.gitignore"),
    kit: JSON.parse(setup.named(setup.read("kit/agent-kit.json"))),
    store: readdirSync(join(setup.at, ".agent-kit"), { recursive: true })
      .map(String)
      .filter((name) => !/^(sdks|tools)/.test(name))
      .sort(),
  });
  const stopped = setup.run("--stop");
  assert.deepEqual([stopped.status, stopped.stdout], [0, "Stopped. Your data is still here.\n"]);
  assert.match(setup.read("docker"), /stop --time 5 agent-kit-\w+-office/);
  assert.match(setup.read("docker"), /--project-name agent-kit-\w+-parser stop/);
});

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const)
  test(`${signal} ends the products first, then Kit, and Agent Access last`, async (t) => {
    const setup = pretendSetup(t);
    const { child, ended, says } = setup.start(...setup.first("tables,crm"));
    await says("Everything is started.");
    child.kill(signal);
    // Somebody who is impatient changes nothing.
    setTimeout(() => child.kill(signal), 60);
    assert.deepEqual(await ended, { status: 0, signal: null });
    const journal = setup.journal().slice(4);
    assert.deepEqual(sorted(journal.slice(0, 2)), ["stop crm", "stop tables"]);
    assert.deepEqual(sorted(journal.slice(2, 4)), ["ended crm", "ended tables"]);
    assert.deepEqual(journal.slice(4), ["stop kit", "ended kit", "stop access", "ended access"]);
    const again = setup.run("--stop");
    assert.deepEqual([again.status, again.stdout], [0, "Nothing runs here.\n"]);
  });

test("a stop in the middle of the start leaves nothing running, and the next start goes on", async (t) => {
  const setup = pretendSetup(t);
  setup.put("waits-tables", "");
  const { child, ended } = setup.start(...setup.first("tables,crm"));
  while (!setup.read("journal").includes("start tables"))
    await new Promise((ready) => setTimeout(ready, 50));
  child.kill("SIGTERM");
  assert.equal((await ended).signal, null);
  await setup.ends();
  rmSync(join(setup.home, "waits-tables"));
  const { status, stdout } = setup.run("--background");
  assert.equal(status, 0);
  assert.match(stdout, /^Everything is started\.$/m);
});

test("Ctrl+C while it starts in the background ends only the waiting", async (t) => {
  const setup = pretendSetup(t);
  setup.put("waits-tables", "");
  const { child, ended, says } = setup.start(...setup.first("tables"), "--background");
  await says("Starting.");
  await setup.begins("access");
  child.kill("SIGINT");
  assert.deepEqual(await ended, { status: null, signal: "SIGINT" });
  assert.equal(setup.isRunning(), true);
  assert.equal(setup.run("--stop").stdout, "Stopped. Your data is still here.\n");
  assert.equal(setup.isRunning(), false);
});

test("whoever waits for one in the background is told when something ends it", async (t) => {
  const setup = pretendSetup(t);
  setup.put("waits-tables", "");
  const { says, ended, said } = setup.start(...setup.first("tables"), "--background");
  await says("Starting.");
  await setup.begins("access");
  const [pid] = setup.read("kit/.agent-kit/running").split("\n");
  process.kill(Number(pid), "SIGKILL");
  assert.deepEqual(await ended, { status: 1, signal: null });
  assert.match(said(), /It did not start\./);
});

test("a second start changes nothing that runs, and stays the same in agent-kit.json", (t) => {
  const setup = pretendSetup(t);
  assert.equal(setup.run(...setup.first("tables"), "--background").status, 0);
  const file = setup.read("kit/agent-kit.json");
  const journal = setup.journal();
  const plain = setup.run();
  assert.deepEqual(
    [plain.status, plain.stderr],
    [
      1,
      "It runs already. Use --add, --remove or --app to change it, --background after you changed agent-kit.json, or --stop.\n",
    ],
  );
  const again = setup.run("--background");
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /It ran already\. After a change in \.env, use --stop first\.\n$/);
  const refused = setup.run(...setup.first("crm"), "--background");
  assert.equal(refused.status, 1);
  assert.match(
    refused.stderr,
    /has a setup already\. Use --add or --remove, or change agent-kit\.json/,
  );
  assert.deepEqual(setup.journal(), journal);
  assert.equal(setup.read("kit/agent-kit.json"), file);
});

test("of two starts at the same moment one runs, and --stop finds it", async (t) => {
  const setup = pretendSetup(t);
  setup.run(...setup.first("tables"), "--background");
  setup.run("--stop");
  // As after a crash: the number is there, and nobody runs.
  setup.put("kit/.agent-kit/running", "999999\nsome day");
  const both = [setup.start("--background"), setup.start("--background")];
  const ends = await Promise.all(both.map(({ ended }) => ended));
  const said = both.map((one) => one.said()).join();
  assert.deepEqual(ends.map(({ status }) => status).sort(), [0, 1], said);
  assert.match(said, /started here at the same moment/);
  assert.equal(setup.run("--stop").stdout, "Stopped. Your data is still here.\n");
  assert.equal(setup.isRunning(), false);
});

test("a key of blanks in .env is none", (t) => {
  const setup = pretendSetup(t);
  setup.put("kit/.env", 'ANTHROPIC_API_KEY="  "\n');
  assert.equal(setup.run(...setup.first("brain"), "--background").status, 0);
  assert.equal(setup.given().brain?.env.ANTHROPIC_API_KEY, undefined);
});

test("products come and go while the others run", (t) => {
  const setup = pretendSetup(t);
  assert.equal(setup.run(...setup.first("tables"), "--background").status, 0);
  const added = setup.run("--add", "crm");
  assert.equal(added.status, 0, added.stderr);
  assert.match(added.stdout, /^ {2}CRM +http/m);
  assert.deepEqual(setup.journal().slice(3), ["start crm"]);
  const removed = setup.run("--remove", "tables");
  assert.equal(removed.status, 0, removed.stderr);
  assert.doesNotMatch(removed.stdout, /Tables/);
  assert.deepEqual(setup.journal().slice(4), ["stop tables", "ended tables"]);
  assert.ok(existsSync(join(setup.at, ".agent-kit/data/tables")));
});

test("a product that does not start is named with its log, and the others run", (t) => {
  const setup = pretendSetup(t);
  setup.put("breaks-tables", "");
  const partly = setup.run(...setup.first("tables,crm"), "--background");
  assert.equal(partly.status, 1);
  assert.ok(
    partly.stdout.includes(
      `! Tables: tables did not start. See ${setup.at}/.agent-kit/logs/tables.log\n`,
    ),
    partly.stdout,
  );
  assert.match(partly.stdout, /^Started, except Tables\.$/m);
  assert.match(partly.stdout, /goes on running in the background/);
  const added = setup.run("--add", "kanban");
  assert.equal(added.status, 1);
  assert.match(added.stdout, /^Started, except Tables\.$/m);
});

test("when no product starts, nothing goes on running, and it says so", async (t) => {
  const setup = pretendSetup(t);
  setup.put("breaks-tables", "");
  const none = setup.run(...setup.first("tables"), "--background");
  assert.deepEqual([none.status, none.stderr], [1, "It did not start.\n"]);
  assert.match(none.stdout, /^! Tables: tables did not start\. See /m);
  await setup.ends();
});

test("another version copies all data before Agent Access opens it, and deletes nothing", (t) => {
  const setup = pretendSetup(t);
  assert.equal(setup.run(...setup.first("office"), "--background").status, 0);
  assert.equal(setup.run("--stop").status, 0);
  assert.equal(setup.read("kit/.agent-kit/version"), manifest.version);
  const secrets = readdirSync(join(setup.at, ".agent-kit/secrets"));
  const owner = setup.read("kit/.agent-kit/secrets/owner-key");
  setup.put("kit/.agent-kit/version", "0.3.0");
  setup.put("kit/.agent-kit/data/access/state.json.before", "as 0.3.0 left it");
  const before = setup.read("kit/.agent-kit/data/access/state.json");
  const { status, stdout, stderr } = setup.run("--add", "tables", "--background");
  assert.equal(status, 0, stderr);
  const [copy = ""] = readdirSync(join(setup.at, ".agent-kit/backups"));
  assert.match(copy, /^0\.3\.0-until-\d{4}-\d\d-\d\dT\d{6}$/);
  const to = `kit/.agent-kit/backups/${copy}`;
  assert.ok(
    stdout.includes(
      `This is a new version. A copy of your data from before is in ${setup.home}/${to}\n`,
    ),
  );
  // What was connected after the copy is not in it.
  assert.equal(setup.read(`${to}/data/access/state.json`), before);
  assert.notEqual(setup.read("kit/.agent-kit/data/access/state.json"), before);
  assert.match(setup.read(`${to}/office.sql`), /^-- the database of Office\n.* complete\n$/);
  assert.equal(statSync(join(setup.home, to, "office.sql")).mode & 0o777, 0o600);
  assert.equal(setup.read("kit/.agent-kit/data/access/state.json.before"), "as 0.3.0 left it");
  assert.equal(setup.read("kit/.agent-kit/secrets/owner-key"), owner);
  assert.deepEqual(readdirSync(join(setup.at, ".agent-kit/secrets")), secrets);
});

test("Office of another version waits until its database is copied, however long that takes", async (t) => {
  const setup = pretendSetup(t);
  setup.run(...setup.first("tables,office"), "--background");
  setup.run("--stop");
  setup.put("kit/.agent-kit/version", "0.3.1");
  const started = () => setup.journal().filter((line) => line === "start office").length;
  const copies = () => {
    const at = join(setup.at, ".agent-kit/backups");
    return readdirSync(at, { recursive: true }).filter((name) =>
      String(name).endsWith("office.sql"),
    );
  };
  assert.equal(started(), 1);

  // Somebody stops it while the copy is made.
  setup.put("slow-dump", "");
  const { child, ended } = setup.start();
  while (!setup.read("docker").includes("pg_dump")) await new Promise((r) => setTimeout(r, 50));
  child.kill("SIGTERM");
  await ended;
  await setup.ends();
  rmSync(join(setup.home, "slow-dump"));
  assert.deepEqual([started(), copies()], [1, []]);

  // The copy fails. The others run.
  setup.put("breaks-dump", "");
  const broken = setup.run("--background");
  assert.equal(broken.status, 1);
  assert.match(broken.stdout, /^! Office: The database of Office could not be copied/m);
  assert.match(broken.stdout, /^Started, except Office\.$/m);
  rmSync(join(setup.home, "breaks-dump"));
  assert.deepEqual([started(), copies()], [1, []]);

  // Left out for a while, and added again.
  assert.equal(setup.run("--remove", "office").status, 0);
  assert.equal(setup.run("--stop").status, 0);
  assert.equal(setup.run("--background").status, 0);
  assert.deepEqual([started(), copies()], [1, []]);
  assert.equal(setup.run("--add", "office").status, 0);
  assert.equal(started(), 2);
  const [copy = ""] = copies().map(String);
  assert.match(copy, /^0\.3\.1-until-/);
  assert.match(
    setup.read(`kit/.agent-kit/backups/${copy}`),
    /the database of Office\n.* complete\n$/,
  );

  // Once is enough.
  const dumps = () => setup.read("docker").split("pg_dump").length;
  const before = dumps();
  setup.run("--stop");
  assert.equal(setup.run("--background").status, 0);
  assert.equal(dumps(), before);
});

test("--only-setup connects everything and starts no product", (t) => {
  const setup = pretendSetup(t);
  const { status, stdout } = setup.run(...setup.first("tables"), "--only-setup");
  assert.equal(status, 0);
  assert.equal(
    stdout,
    "Getting the products. The first time takes a minute or two.\n  access\n  kit\nStarting.\n  tables\n",
  );
  assert.deepEqual(setup.journal(), [
    "start access",
    "start kit",
    "stop kit",
    "ended kit",
    "stop access",
    "ended access",
  ]);
  assert.match(setup.read("kit/.agent-kit/settings/tables.env"), /^AGENT_ACCESS_SECRET=\w/m);
});

test("what the last one left behind after a crash is named, and not started twice", async (t) => {
  const setup = pretendSetup(t);
  const { child, ended, says } = setup.start(...setup.first("tables"));
  await says("Everything is started.");
  child.kill("SIGKILL");
  await ended;
  const { status, stdout, stderr } = setup.run("--background");
  assert.deepEqual([status, stderr], [1, "It did not start.\n"]);
  assert.match(stdout, /^Something else already answers at http:\/\/localhost:\d+\/readyz\./m);
});
