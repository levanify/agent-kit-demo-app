/** What the page and the server of the demo say to each other. */
import { Schema } from "effect";
import { type ProductId as KitProductId, productIds } from "../kit/src/folders.ts";

/** The chat is not one of them: it is part of this app. */
export type ProductId = Exclude<KitProductId, "harness">;
/** All that the demo can show, in the order of their ports. */
export const demoProducts = productIds.filter((id): id is ProductId => id !== "harness");

export const ProductId = Schema.Literals(demoProducts);

const Scopes = Schema.Array(Schema.String);
export const Me = Schema.Struct({
  person: Schema.Struct({ id: Schema.String, name: Schema.String, email: Schema.String }),
  organizations: Schema.Array(
    Schema.Struct({ id: Schema.String, name: Schema.String, role: Schema.String }),
  ),
  accessUrl: Schema.String,
  /** The one of the demo. */
  organization: Schema.String,
  kit: Schema.Struct({
    resource: Schema.String,
    allowPage: Schema.NullOr(Schema.String),
    allowed: Schema.Boolean,
  }),
  /** The kinds of models that this server pays for. */
  sharedKeys: Schema.Array(Schema.String),
  products: Schema.Array(
    Schema.Struct({
      id: ProductId,
      name: Schema.String,
      url: Schema.String,
      allowed: Schema.NullOr(Scopes),
      allowPage: Schema.NullOr(Schema.String),
    }),
  ),
});
export type Me = typeof Me.Type;

export const Health = Schema.Array(
  Schema.Struct({
    id: Schema.String,
    up: Schema.Boolean,
    /** Why it did not start. */
    problem: Schema.NullOr(Schema.String),
  }),
);
export type Health = typeof Health.Type;
/** What somebody added to a message, as text. */
export const ReadFile = Schema.Struct({ name: Schema.String, text: Schema.String });
export type ReadFile = typeof ReadFile.Type;
