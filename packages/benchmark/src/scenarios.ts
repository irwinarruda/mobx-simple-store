import { autorun } from "mobx";

import {
  createDeep,
  createKind,
  createOrders,
  createRandom,
  createRows,
  createWide,
} from "./data.ts";
import {
  readDeep,
  readFirstRows,
  readKind,
  readOrders,
  readRows,
  readWide,
} from "./read.ts";
import {
  KindNames,
  type KindName,
  type Library,
  type OrderStore,
  type Row,
  type RowStore,
} from "./types.ts";

export type Scenario = {
  name: string;
  label: string;
  group: string;
  // Untimed. Runs once per process, or before every sample when `isFresh`.
  setup(library: Library): any;
  isFresh?: boolean;
  // Untimed. Runs before every sample.
  before?(context: any, sample: number): void;
  // Timed
  run(context: any, library: Library): unknown;
  // What has to be the same in every library after `run`
  result(context: any, library: Library): unknown;
};

const RowCount = 10_000;
const OrderCount = 1_000;
const WideCount = 10;
const DeepCount = 20;
const KindCount = 1_000;

function setupRows(library: Library) {
  const store = library.createRowStore(createRows(RowCount));
  readRows(store);
  return { store };
}

function setupOrders(library: Library) {
  const store = library.createOrderStore(createOrders(OrderCount));
  readOrders(store);
  return { store };
}

function getJSON(context: { store: object }, library: Library) {
  return library.toJSON(context.store);
}

type RowContext = { store: RowStore; rows: Row[] };
type OrderContext = { store: OrderStore };

function createRowsScenario(count: number): Scenario {
  return {
    name: `createRows${count}`,
    label: `Create ${count.toLocaleString("en-US")} rows and read them`,
    group: "Create",
    setup: () => ({}),
    before(context) {
      context.store = undefined;
      context.rows = createRows(count);
    },
    run(context, library) {
      context.store = library.createRowStore(context.rows);
      return readRows(context.store);
    },
    result: getJSON,
  };
}

// 1 row in every 100 has a new price, as in a list that is polled from a server
export function createRefreshedRows(sample: number) {
  const rows = createRows(RowCount);
  for (let index = 0; index < RowCount; index += 100) {
    rows[index].price += sample + 1;
  }
  return rows;
}

export const Scenarios: Scenario[] = [
  createRowsScenario(1_000),
  createRowsScenario(RowCount),
  createRowsScenario(100_000),
  {
    name: "createRowsUnread",
    label: "Create 10,000 rows without reading them",
    group: "Create",
    setup: () => ({}),
    before(context) {
      context.store = undefined;
      context.rows = createRows(RowCount);
    },
    run(context, library) {
      context.store = library.createRowStore(context.rows);
    },
    result: getJSON,
  },
  {
    name: "createOrders",
    label: "Create 1,000 complex orders (7 models each) and read them",
    group: "Create",
    setup: () => ({}),
    before(context) {
      context.store = undefined;
      context.orders = createOrders(OrderCount);
    },
    run(context, library) {
      context.store = library.createOrderStore(context.orders);
      return readOrders(context.store);
    },
    result: getJSON,
  },
  {
    name: "createWide",
    label: "Create 10 objects with 1,000 properties and read them",
    group: "Create",
    setup: () => ({}),
    before(context) {
      context.data = Array.from({ length: WideCount }, (_, i) => createWide(i));
    },
    run(context, library) {
      context.stores = context.data.map((data: any) =>
        library.createWideStore(data)
      );
      return context.stores.map(readWide);
    },
    result: (context, library) => context.stores.map(library.toJSON),
  },
  {
    name: "createDeep",
    label: "Create 20 trees with 100 levels and read them",
    group: "Create",
    setup: () => ({}),
    before(context) {
      context.data = Array.from({ length: DeepCount }, createDeep);
    },
    run(context, library) {
      context.stores = context.data.map((data: any) =>
        library.createDeepStore(data)
      );
      return context.stores.map(readDeep);
    },
    result: (context, library) => context.stores.map(library.toJSON),
  },
  {
    name: "readRows",
    label: "Read every property of 10,000 rows",
    group: "Read and write",
    setup: setupRows,
    run: ({ store }: RowContext) => readRows(store),
    result: getJSON,
  },
  {
    name: "bulkAction",
    label: "Change 10,000 rows in one action",
    group: "Read and write",
    setup: setupRows,
    run: ({ store }: RowContext) => store.raisePrices(),
    result: getJSON,
  },
  {
    name: "smallActions",
    label: "Change 10,000 rows, one action each",
    group: "Read and write",
    setup: setupRows,
    run({ store }: RowContext) {
      for (const row of store.rows) {
        row.setPrice(row.price + 1);
      }
    },
    result: getJSON,
  },
  {
    name: "asyncActions",
    label: "Run 10,000 async actions",
    group: "Read and write",
    setup: setupRows,
    run: ({ store }: RowContext) =>
      Promise.all(store.rows.map((row) => row.save(row.price + 1))),
    result: getJSON,
  },
  {
    name: "editOrders",
    label: "Edit two nested values in 1,000 orders",
    group: "Read and write",
    setup: setupOrders,
    before(context, sample) {
      context.sample = sample;
    },
    run({ store, sample }: OrderContext & { sample: number }) {
      for (const order of store.orders) {
        order.edit(`City ${sample}`, sample);
      }
    },
    result: getJSON,
  },
  {
    name: "replaceCustomers",
    label: "Replace a nested object with JSON in 1,000 orders",
    group: "Read and write",
    setup: setupOrders,
    before(context, sample) {
      context.customers = createOrders(OrderCount).map(({ customer }) => ({
        ...customer,
        name: `${customer.name} ${sample}`,
      }));
    },
    run({ store, customers }: OrderContext & { customers: any[] }) {
      store.orders.forEach((order, index) => {
        order.setCustomer(customers[index]);
      });
    },
    result: getJSON,
  },
  {
    name: "observedTotal",
    label: "Change 50 rows while a total of 10,000 is observed",
    group: "Reactions",
    setup(library) {
      const context = { ...setupRows(library), total: 0 };
      autorun(() => {
        context.total = context.store.grandTotal;
      });
      return context;
    },
    run({ store }: RowContext) {
      for (let index = 0; index < 50; index++) {
        const row = store.rows[index * 200];
        row.setPrice(row.price + 1);
      }
    },
    result: (context) => context.total,
  },
  {
    name: "observedRows",
    label: "Change 10,000 rows, each with its own observer",
    group: "Reactions",
    setup(library) {
      const context = { ...setupRows(library), sum: 0 };
      for (const row of context.store.rows) {
        autorun(() => {
          context.sum += row.total;
        });
      }
      return context;
    },
    run: ({ store }: RowContext) => store.raisePrices(),
    result: (context) => context.sum,
  },
  {
    name: "pushRows",
    label: "Push 10,000 rows, one at a time",
    group: "Arrays",
    isFresh: true,
    setup: (library) => ({
      store: library.createRowStore([]),
      rows: createRows(RowCount),
    }),
    run({ store, rows }: RowContext) {
      store.pushOneByOne(rows);
      return readRows(store);
    },
    result: getJSON,
  },
  {
    name: "pushRowsAtOnce",
    label: "Push 10,000 rows in one call",
    group: "Arrays",
    isFresh: true,
    setup: (library) => ({
      store: library.createRowStore([]),
      rows: createRows(RowCount),
    }),
    run({ store, rows }: RowContext) {
      store.push(rows);
      return readRows(store);
    },
    result: getJSON,
  },
  {
    name: "insertRows",
    label: "Insert 100 rows at the start of 10,000",
    group: "Arrays",
    setup: setupRows,
    before(context, sample) {
      if (sample > 0) {
        context.store.removeAt(0, 100);
      }
      context.rows = createRows(100, RowCount * (sample + 1));
    },
    run({ store, rows }: RowContext) {
      store.insertFirst(rows);
      return readFirstRows(store, rows.length);
    },
    result: getJSON,
  },
  {
    name: "removeRows",
    label: "Remove 100 rows from the middle of 10,000",
    group: "Arrays",
    setup: setupRows,
    before(context, sample) {
      if (sample > 0) {
        context.store.push(createRows(100, RowCount * sample));
        readRows(context.store);
      }
    },
    run: ({ store }: RowContext) => store.removeAt(RowCount / 2, 100),
    result: getJSON,
  },
  {
    name: "filterRows",
    label: "Filter 10,000 rows down to half",
    group: "Arrays",
    isFresh: true,
    setup: setupRows,
    run: ({ store }: RowContext) => store.keepAvailable(),
    result: getJSON,
  },
  {
    name: "sortRows",
    label: "Sort 10,000 rows by price",
    group: "Arrays",
    setup: setupRows,
    before(context, sample) {
      const random = createRandom(sample + 1);
      for (const row of context.store.rows) {
        row.setPrice(Math.floor(random() * 1_000_000));
      }
    },
    run: ({ store }: RowContext) => store.sortByPrice(),
    result: getJSON,
  },
  {
    name: "refreshRows",
    label: "Refresh 10,000 rows with JSON where 1% changed",
    group: "Loading JSON",
    setup: setupRows,
    before(context, sample) {
      context.rows = createRefreshedRows(sample);
    },
    run({ store, rows }: RowContext) {
      store.load(rows);
      return readRows(store);
    },
    result: getJSON,
  },
  {
    name: "replaceRows",
    label: "Assign 10,000 different rows over 10,000",
    group: "Loading JSON",
    setup: setupRows,
    before(context, sample) {
      context.rows = createRows(RowCount, RowCount * (sample + 1));
    },
    run({ store, rows }: RowContext) {
      store.load(rows);
      return readRows(store);
    },
    result: getJSON,
  },
  {
    name: "clearAndReplaceRows",
    label: "The same, clearing the list first",
    group: "Loading JSON",
    setup: setupRows,
    before(context, sample) {
      context.rows = createRows(RowCount, RowCount * (sample + 1));
    },
    run({ store, rows }: RowContext) {
      store.clearAndLoad(rows);
      return readRows(store);
    },
    result: getJSON,
  },
  {
    name: "exportChanged",
    label: "Export 10,000 rows to JSON after changing all of them",
    group: "Exporting JSON",
    setup: setupRows,
    before: ({ store }) => store.raisePrices(),
    run(context, library) {
      context.json = library.toJSON(context.store);
    },
    result: (context) => context.json,
  },
  {
    name: "exportOneChange",
    label: "Export 10,000 rows to JSON after changing one",
    group: "Exporting JSON",
    setup: setupRows,
    before(context, sample) {
      if (sample === 0) {
        context.store.raisePrices();
      }
      context.store.rows[sample].setPrice(-1 - sample);
    },
    run(context, library) {
      context.json = library.toJSON(context.store);
    },
    result: (context) => context.json,
  },
];

function createKindScenarios(kind: KindName): Scenario[] {
  const scenarios: Scenario[] = [
    {
      name: `create:${kind}`,
      label: `Create and read 10,000 properties of ${kind}`,
      group: "Property types",
      setup: () => ({}),
      before(context) {
        context.store = undefined;
        context.data = createKind(kind, KindCount);
      },
      run(context, library) {
        context.store = library.createKindStore(kind, context.data);
        return readKind(context.store);
      },
      result: getJSON,
    },
  ];
  // The point of a constant is that it never changes
  if (kind !== "constant") {
    scenarios.push({
      name: `write:${kind}`,
      label: `Write 10,000 properties of ${kind}`,
      group: "Property types",
      setup(library) {
        const store = library.createKindStore(
          kind,
          createKind(kind, KindCount)
        );
        readKind(store);
        return { store };
      },
      before(context, sample) {
        context.data = createKind(kind, KindCount, sample + 1);
      },
      run({ store, data }) {
        store.write(data);
        return readKind(store);
      },
      result: getJSON,
    });
  }
  return scenarios;
}

export const KindScenarios = KindNames.flatMap(createKindScenarios);
