import { setTimeout } from "node:timers/promises";

import {
  createDeep,
  createKind,
  createOrders,
  createRows,
  createWide,
} from "./data.ts";
import {
  readDeep,
  readKind,
  readOrders,
  readRows,
  readWide,
} from "./read.ts";
import { KindNames, type Library } from "./types.ts";

export type MemoryCase = {
  name: string;
  label: string;
  count: number;
  create(library: Library, count: number): any;
  read(store: any): unknown;
};

export type MemoryResult = { created: number; read: number; exported: number };

function createRowsCase(count: number): MemoryCase {
  return {
    name: `rows${count}`,
    label: `${count.toLocaleString("en-US")} rows`,
    count,
    create: (library, count) => library.createRowStore(createRows(count)),
    read: readRows,
  };
}

function createWideStores(library: Library, count: number) {
  return Array.from({ length: count }, (_, i) =>
    library.createWideStore(createWide(i))
  );
}

function createDeepStores(library: Library, count: number) {
  return Array.from({ length: count }, () =>
    library.createDeepStore(createDeep())
  );
}

export const MemoryCases: MemoryCase[] = [
  createRowsCase(1_000),
  createRowsCase(10_000),
  createRowsCase(100_000),
  {
    name: "orders",
    label: "1,000 complex orders",
    count: 1_000,
    create: (library, count) => library.createOrderStore(createOrders(count)),
    read: readOrders,
  },
  {
    name: "wide",
    label: "10 objects with 1,000 properties",
    count: 10,
    create: createWideStores,
    read: (stores) => stores.map(readWide),
  },
  {
    name: "deep",
    label: "20 trees with 100 levels",
    count: 20,
    create: createDeepStores,
    read: (stores) => stores.map(readDeep),
  },
];

export const KindMemoryCases: MemoryCase[] = KindNames.map((kind) => ({
  name: `kind:${kind}`,
  label: `10,000 properties of ${kind}`,
  count: 1_000,
  create: (library, count) =>
    library.createKindStore(kind, createKind(kind, count)),
  read: readKind,
}));

// Waiting first empties the stack, where the last call can still hold a store
async function getHeap() {
  await setTimeout(10);
  for (let i = 0; i < 4; i++) {
    globalThis.gc!();
  }
  return process.memoryUsage().heapUsed;
}

const WarmupRuns = 100;
const CompiledCodeLimit = 3_000_000;

function exportStore(library: Library, store: any) {
  if (Array.isArray(store)) {
    store.forEach(library.toJSON);
  } else {
    library.toJSON(store);
  }
}

// Heap that is still in use, after garbage collection, because the store exists.
// The JSON it was created from is not kept by the benchmark.
export async function measureMemory(
  { count, create, read }: MemoryCase,
  library: Library
): Promise<MemoryResult> {
  const holder: { store?: any } = {};
  const steps = {
    create: (size: number) => void (holder.store = create(library, size)),
    read: () => void read(holder.store),
    export: () => exportStore(library, holder.store),
  };
  const clean = await getHeap();
  // Once in full, so compiled code does not count as memory of the store. Then with a
  // single item, because the engine can hold the last stores for a while.
  for (const size of [count, ...Array(WarmupRuns).fill(1)]) {
    steps.create(size);
    steps.read();
    steps.export();
  }
  holder.store = undefined;
  const start = await getHeap();
  if (start - clean > CompiledCodeLimit) {
    throw new Error("The heap was not clean before measuring");
  }
  steps.create(count);
  const created = (await getHeap()) - start;
  steps.read();
  const afterRead = (await getHeap()) - start;
  steps.export();
  const exported = (await getHeap()) - start;
  // Keeps the store alive until the last measure
  steps.read();
  return { created, read: afterRead, exported };
}
