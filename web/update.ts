/** What follows from what happened: the next model, and what has to be done now. It does nothing itself. */
import {
  type Command,
  chosenModel,
  type Draft,
  type Message,
  type Model,
  newDraft,
  newKit,
  type Tour,
} from "./state.ts";

type Next = readonly [Model, readonly Command[]];
const only = (model: Model): Next => [model, []];
const draftOf = (model: Model, change: Partial<Draft>): Model => ({
  ...model,
  draft: { ...model.draft, ...change },
});
const tourOf = (model: Model, change: Partial<Tour>): Model => ({
  ...model,
  tour: { ...model.tour, ...change },
});
const kitOf = (model: Model, change: Partial<Model["kit"]>): Model => ({
  ...model,
  kit: { ...model.kit, ...change },
});

/** The address changes first, and `moved` follows from that. */
function go(model: Model, page: string, id: string | undefined, isNarrow: boolean): Next {
  const next = { ...model, isMenuOpen: false, shown: isNarrow ? undefined : model.shown };
  return [next, [{ do: "go", hash: id ? `${page}/${id}` : page }]];
}

function moved(model: Model, { place, isNarrow }: Extract<Message, { type: "moved" }>): Next {
  const isSame = place.page === model.place.page && place.id === model.place.id;
  const next: Model = {
    ...{ ...model, place, isMenuOpen: false },
    shown: isNarrow ? undefined : model.shown,
    // Each visit starts anew.
    ...(!isSame && { draft: newDraft(model.draft.visit + 1), kit: newKit }),
  };
  return [next, !isSame && place.page === "kit" ? [{ do: "load connections" }] : []];
}

function send(model: Model): Next {
  const { draft, me, place, plugs, shown, unplugged } = model;
  const { files, text, visit } = draft;
  if (!me || (!text.trim() && !files.length)) return only(model);
  const chosen = chosenModel(model);
  if (!chosen)
    return only(
      draftOf(model, {
        problem: "Add a key for Claude, GPT or Gemini first. It takes a minute, under Your kit.",
      }),
    );
  const connections = plugs
    .filter(
      ({ name, allowed }) =>
        name === "agent-kit" &&
        allowed?.organization === me.organization &&
        !unplugged.includes(name),
    )
    .map(({ name }) => name);
  const context = [
    ...(shown ? [`The user is looking at ${shown}.`] : []),
    ...files.map(({ name, text: inside }) => `The file ${name}, as text:\n${inside}`),
  ].join("\n\n");
  const added = files.map(({ name }) => `\n[File: ${name}]`).join("");
  const message = { model: chosen.id, text: text + added, ...(context && { context }) };
  const { organization } = me;
  return [
    draftOf(model, { problem: undefined }),
    [{ do: "send", visit, id: place.id, organization, connections, message }],
  ];
}

/** The next step of a tour, or its end. */
function step(model: Model): Next {
  const [running, ...next] = model.tour.next;
  if (!running) return only(tourOf(model, { isBusy: false }));
  const chosen = model.tour.follows ? running : model.tour.chosen;
  return [tourOf(model, { running, next, chosen }), [{ do: "take", step: running }]];
}

/** An answer to a chat that somebody left is for nobody. */
const isLate = (model: Model, message: Message) =>
  "visit" in message && message.visit !== model.draft.visit;

export function update(model: Model, message: Message): Next {
  if (isLate(model, message)) return only(model);
  switch (message.type) {
    case "came":
      return only({ ...model, me: message.me, unplugged: message.unplugged });
    case "health":
      return only({ ...model, health: message.health });
    case "looked":
      return only({ ...model, problem: message.problem });
    case "refreshed":
      return only({ ...model, ...message.all });
    case "broke":
      return only({ ...model, problem: message.problem });
    case "moved":
      return moved(model, message);
    case "go":
      return go(model, message.page, message.id, message.isNarrow);
    case "menu": {
      const next = { ...model, isMenuOpen: message.isOpen };
      if (message.isOpen) return [next, [{ do: "focus", on: "nav .new" }]];
      return [next, message.byKey ? [{ do: "focus", on: ".menu" }] : []];
    }
    case "visit": {
      const { path, product } = message;
      const now = model.frames[product];
      const next = { ...model, shown: product, isMenuOpen: false };
      if (now && (path === undefined || path === now.path)) return only(next);
      const frame = { path: path ?? "/", visit: (now?.visit ?? 0) + 1 };
      return only({ ...next, frames: { ...model.frames, [product]: frame } });
    }
    case "loaded":
      return only({ ...model, loaded: [...model.loaded, message.frame] });
    case "wide":
      return only({ ...model, isWide: message.isWide });
    case "close":
      return only({ ...model, shown: undefined });
    case "plug": {
      const others = model.unplugged.filter((one) => one !== message.name);
      const unplugged = message.isOn ? others : [...others, message.name];
      const person = model.me?.person.id;
      const value = JSON.stringify(unplugged);
      return [
        { ...model, unplugged },
        person ? [{ do: "keep", name: `kit-disabled:${person}`, value }] : [],
      ];
    }
    case "remove":
      return [model, [{ do: "remove", id: message.id, title: message.title }]];
    case "removed": {
      if (model.place.id !== message.id) return [model, [{ do: "refresh" }]];
      const [next, commands] = go(model, "chat", undefined, message.isNarrow);
      return [next, [...commands, { do: "refresh" }]];
    }

    case "wrote":
      return only(draftOf(model, { text: message.text }));
    case "idea": {
      const { text } = model.draft;
      const both = text ? `${text.trimEnd()}\n${message.text}` : message.text;
      return [draftOf(model, { text: both }), [{ do: "focus", on: ".composer textarea" }]];
    }
    case "model":
      return [{ ...model, wanted: message.id }, [{ do: "keep", name: "model", value: message.id }]];
    case "send":
      return send(model);
    case "sent":
      return only(draftOf(model, { text: "", files: [] }));
    case "started": {
      const [next, commands] = go(model, "chat", message.id, message.isNarrow);
      return [next, [...commands, { do: "refresh" }]];
    }
    case "add":
      return [
        draftOf(model, { problem: undefined }),
        [{ do: "read", visit: model.draft.visit, files: message.files }],
      ];
    case "reading":
      return only(draftOf(model, { reading: message.name }));
    case "read":
      return only(draftOf(model, { files: [...model.draft.files, message.file] }));
    case "unsent":
      return only(draftOf(model, { problem: message.problem }));
    case "drop":
      return only(
        draftOf(model, { files: model.draft.files.filter((_, at) => at !== message.at) }),
      );
    case "pick": {
      const { answers } = model.draft;
      const given = { ...answers[message.request], [message.question]: [message.label] };
      return only(draftOf(model, { answers: { ...answers, [message.request]: given } }));
    }

    case "tour": {
      const results = Object.fromEntries(message.results.map((one) => [one.step, one]));
      const chosen = "office" in results ? "office" : model.tour.chosen;
      return only(tourOf(model, { results, chosen }));
    }
    case "choose":
      return only(tourOf(model, { chosen: message.step, follows: false }));
    case "take": {
      const { steps } = message;
      const next = tourOf(model, { isBusy: true, follows: true });
      if (steps.length > 1) return [next, [{ do: "restart", steps }]];
      return step(tourOf(next, { problem: undefined, next: steps }));
    }
    case "restarted":
      return step(tourOf(model, { results: {}, problem: undefined, next: message.steps }));
    case "step": {
      const { result } = message;
      const results = { ...model.tour.results, [result.step]: result };
      const next = tourOf(model, { results, running: undefined });
      if (result.status === "failed" || !model.tour.next.length)
        return only(tourOf(next, { isBusy: false, next: [] }));
      return only(next);
    }
    case "next":
      return step(model);
    case "tour broke":
      return only(
        tourOf(model, { problem: message.problem, running: undefined, isBusy: false, next: [] }),
      );

    case "connections":
      return only(kitOf(model, { connections: message.connections }));
    case "typed":
      return only(kitOf(model, { typed: { ...model.kit.typed, [message.of]: message.key } }));
    case "save key": {
      const key = model.kit.typed[message.of];
      if (!key) return only(model);
      return [kitOf(model, { problem: undefined }), [{ do: "put key", of: message.of, key }]];
    }
    case "remove key":
      return [kitOf(model, { problem: undefined }), [{ do: "remove key", of: message.of }]];
    case "saved key": {
      const { [message.of]: _, ...typed } = model.kit.typed;
      return only(kitOf(model, { typed }));
    }
    case "kit broke":
      return only(kitOf(model, { problem: message.problem }));
  }
}
