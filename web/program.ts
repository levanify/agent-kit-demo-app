/** Holds the one model of the page, and draws it again when something happened. */
import { useCallback, useEffect, useRef, useState } from "react";
import { isNarrow, perform } from "./commands.ts";
import { type Command, type Message, type Model, placeOf, starting } from "./state.ts";
import { update } from "./update.ts";

export type Tell = (message: Message) => void;
const first = () => starting(placeOf(location.hash), localStorage.getItem("model") ?? "");
export function useProgram(): readonly [Model, Tell] {
  const [model, setModel] = useState(first);
  const now = useRef(model);
  const tell = useCallback((message: Message) => {
    const [next, commands] = update(now.current, message);
    now.current = next;
    setModel(next);
    for (const command of commands) perform(command, tell);
  }, []);

  useEffect(() => {
    const begin: Command[] = [{ do: "look" }, { do: "refresh" }, { do: "load tour" }];
    if (now.current.place.page === "kit") begin.push({ do: "load connections" });
    for (const command of begin) perform(command, tell);
    const timer = setInterval(() => perform({ do: "look" }, tell), 15_000);
    const onHash = () =>
      tell({ type: "moved", place: placeOf(location.hash), isNarrow: isNarrow() });
    addEventListener("hashchange", onHash);
    return () => {
      clearInterval(timer);
      removeEventListener("hashchange", onHash);
    };
  }, [tell]);
  return [model, tell];
}
