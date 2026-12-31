/** A person in front of a browser, for tests, which are written with promises. */
import { Redacted } from "effect";
import * as visitor from "../server/visitor.ts";
import { promised } from "./promised.ts";

type Form = Parameters<visitor.Visitor["submit"]>[1];
const personOf = ({ send, open, submit }: visitor.Visitor) => ({
  send: (address: string, init?: RequestInit) => promised(send(address, init)),
  open: (address: string) => promised(open(address)),
  submit: (path: string, form: Form) => promised(submit(path, form)),
});
export type Person = ReturnType<typeof personOf>;
/** `access`: the Agent Access where they sign in. */
export const somebody = (access: string) => personOf(visitor.visitorOf(access));
export const operatorOf = async (access: string, ownerKey: string) =>
  personOf(await promised(visitor.signInAsOperator(access, Redacted.make(ownerKey))));
