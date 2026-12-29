import type { KindName, Order, Row } from "./types.ts";

// Always the same numbers, so every library and every process gets the same data
export function createRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRows(count: number, firstId = 0): Row[] {
  const random = createRandom(firstId + 1);
  return Array.from({ length: count }, (_, index) => ({
    id: firstId + index,
    title: `Product ${firstId + index}`,
    price: Math.floor(random() * 1_000_000),
    quantity: Math.floor(random() * 10),
    available: random() > 0.5,
  }));
}

export function createOrders(count: number): Order[] {
  const random = createRandom(7);
  return Array.from({ length: count }, (_, index) => ({
    id: index,
    code: `ORDER-${index}`,
    paid: random() > 0.5,
    note: random() > 0.5 ? `Note ${index}` : null,
    tags: ["new", `region-${index % 10}`],
    customer: {
      name: `Customer ${index}`,
      email: `customer${index}@example.com`,
      address: {
        street: `Street ${index}`,
        city: `City ${index % 50}`,
        location: { latitude: random(), longitude: random() },
      },
    },
    items: Array.from({ length: 3 }, (_, item) => ({
      id: index * 3 + item,
      name: `Item ${item}`,
      price: Math.floor(random() * 1000),
      quantity: item + 1,
    })),
  }));
}

export const WideKeys = Array.from({ length: 1000 }, (_, i) => `field${i}`);

export function createWide(offset = 0) {
  return Object.fromEntries(WideKeys.map((key, i) => [key, i + offset]));
}

export const DeepLevels = 100;

export function createDeep() {
  let node: any = { value: 0 };
  for (let level = 1; level < DeepLevels; level++) {
    node = { value: level, child: node };
  }
  return node;
}

export const KindFields = Array.from({ length: 10 }, (_, i) => `field${i}`);

const KindValues: Record<KindName, (n: number) => unknown> = {
  string: (n) => `text ${n}`,
  number: (n) => n + 0.5,
  boolean: (n) => n % 2 === 0,
  stringOrNumber: (n) => (n % 2 === 0 ? n + 0.5 : `text ${n}`),
  constant: (n) => `text ${n}`,
  frozen: (n) => ({ x: n, nested: { y: n } }),
  maybeNull: (n) => (n % 2 === 0 ? null : `text ${n}`),
  optional: (n) => (n % 2 === 0 ? undefined : `text ${n}`),
  model: (n) => ({ x: n, y: n }),
  maybeNullModel: (n) => (n % 2 === 0 ? null : { x: n, y: n }),
  composedModel: (n) => ({ x: n, y: n }),
  arrayOfStrings: (n) => [`a ${n}`, `b ${n}`, `c ${n}`],
  arrayOfModels: (n) => [
    { x: n, y: n },
    { x: n + 1, y: n },
  ],
};

export function createKindValue(kind: KindName, n: number) {
  return KindValues[kind](n);
}

// `offset` moves every value, so writing the same shape again always changes it
export function createKind(kind: KindName, count: number, offset = 0) {
  return Array.from({ length: count }, (_, row) =>
    Object.fromEntries(
      KindFields.map((field, i) => [
        field,
        createKindValue(kind, row * KindFields.length + i + offset),
      ])
    )
  );
}
