/** The release of each SDK that this version was tested with. `pnpm pins` writes them. */
import pinned from "../pins.json" with { type: "json" };
import type { SdkId } from "./folders.ts";

export interface Pin {
  version: string;
  commit: string;
}
export const PINS: Record<SdkId, Pin> = pinned;
/** A part of Office that is only in its release, because building it needs Rust. */
export const OFFICE_ENGINE: { url: string; sha256: string } = pinned.office.engine;
