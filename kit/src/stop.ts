import { Schema } from "effect";

/** Something to tell whoever runs this, and not a mistake in this program. `next` is what they can do. */
export class Stop extends Schema.TaggedError<Stop, { readonly brand: unique symbol }>()("Stop", {
  reason: Schema.Literals([
    "command",
    "file",
    "needed",
    "port",
    "running",
    "not started",
    "download",
    "access",
  ]),
  message: Schema.String,
  next: Schema.optionalKey(Schema.String),
}) {}
/** Somebody pressed Escape or Ctrl+C at a question. */
export class Left extends Schema.TaggedError<Left, { readonly brand: unique symbol }>()(
  "Left",
  {},
) {}
export const textOf = ({ message, next }: Stop) => (next ? `${message} ${next}` : message);
