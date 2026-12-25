import { createHarnessClient } from "@levanify/harness-client";

export const client = createHarnessClient({ baseUrl: location.origin });
