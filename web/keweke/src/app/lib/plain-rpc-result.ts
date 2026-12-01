/**
 * Copies a Durable Object RPC result into plain JSON data, typed as the result contract `T`, so a
 * server function can return it.
 */
export function toPlainRpcResult<T>(result: unknown): T {
  // oxlint-disable-next-line unicorn/prefer-structured-clone -- the JSON round trip is the point: structuredClone keeps undefined and non-JSON values that the response must not carry
  const plain: unknown = JSON.parse(JSON.stringify(result));
  // SAFETY: callers pass the result of a Durable Object method whose declared return type is T, and
  // T is JSON data, so its JSON round trip is still a T.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- JSON.parse loses the type; the Durable Object contract above restores it
  return plain as T;
}
