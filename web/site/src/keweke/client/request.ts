import { Schema } from "effect";

import { API_PATH } from "../api.ts";
import type { Contract } from "../api.ts";

/** Calls Keweke's server. Rejects when it can't be reached or answers with an error. */
export const ask = async <Input, Output>(
  { name, input, output }: Contract<Input, Output>,
  value: Input,
): Promise<Output> => {
  const response = await fetch(API_PATH + name, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(Schema.encodeSync(input)(value)),
  });
  if (!response.ok) {
    throw new Error(`Keweke answered ${name} with ${response.status}`);
  }
  return Schema.decodeUnknownPromise(output)(await response.json());
};
