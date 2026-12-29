import type { Library } from "../types.ts";

// The JSON itself, to know how much of the memory is only the data
export const library: Library = {
  createRowStore: (rows) => ({ rows }) as any,
  createOrderStore: (orders) => ({ orders }) as any,
  createWideStore: (data) => data,
  createDeepStore: (data) => data,
  createKindStore: (_, rows) => ({ rows }) as any,
  toJSON: (store) => store,
};
