import { cast, flow, getSnapshot, types } from "mobx-state-tree";

import { DeepLevels, KindFields, WideKeys } from "../data.ts";
import type { Customer, KindName, Library, Row } from "../types.ts";

const RowModel = types
  .model({
    id: types.identifierNumber,
    title: types.string,
    price: types.number,
    quantity: types.number,
    available: types.boolean,
  })
  .views((self) => ({
    get total() {
      return self.price * self.quantity;
    },
  }))
  .actions((self) => ({
    setPrice(price: number) {
      self.price = price;
    },
    save: flow(function* (price: number) {
      yield Promise.resolve();
      self.price = price;
    }),
  }));

const RowStore = types
  .model({ rows: types.array(RowModel) })
  .views((self) => ({
    get grandTotal(): number {
      return self.rows.reduce((sum, row) => sum + row.total, 0);
    },
  }))
  .actions((self) => ({
    load(rows: Row[]) {
      self.rows = cast(rows);
    },
    clearAndLoad(rows: Row[]) {
      self.rows.clear();
      self.rows = cast(rows);
    },
    raisePrices() {
      for (const row of self.rows) {
        row.price += 1;
      }
    },
    pushOneByOne(rows: Row[]) {
      for (const row of rows) {
        self.rows.push(row);
      }
    },
    push(rows: Row[]) {
      self.rows.push(...rows);
    },
    insertFirst(rows: Row[]) {
      self.rows.unshift(...rows);
    },
    removeAt(index: number, count: number) {
      self.rows.splice(index, count);
    },
    keepAvailable() {
      self.rows = cast(self.rows.filter((row) => row.available));
    },
    sortByPrice() {
      self.rows = cast(self.rows.slice().sort((a, b) => a.price - b.price));
    },
  }));

const LocationModel = types.model({
  latitude: types.number,
  longitude: types.number,
});

const AddressModel = types.model({
  street: types.string,
  city: types.string,
  location: LocationModel,
});

const CustomerModel = types.model({
  name: types.string,
  email: types.string,
  address: AddressModel,
});

const ItemModel = types
  .model({
    id: types.identifierNumber,
    name: types.string,
    price: types.number,
    quantity: types.number,
  })
  .views((self) => ({
    get subtotal() {
      return self.price * self.quantity;
    },
  }));

const OrderModel = types
  .model({
    id: types.identifierNumber,
    code: types.string,
    paid: types.boolean,
    note: types.maybeNull(types.string),
    tags: types.array(types.string),
    customer: CustomerModel,
    items: types.array(ItemModel),
  })
  .views((self) => ({
    get total(): number {
      return self.items.reduce((sum, item) => sum + item.subtotal, 0);
    },
  }))
  .actions((self) => ({
    edit(city: string, quantity: number) {
      self.customer.address.city = city;
      self.items[0].quantity = quantity;
    },
    setCustomer(customer: Customer) {
      self.customer = cast(customer);
    },
  }));

const OrderStore = types.model({ orders: types.array(OrderModel) });

const WideStore = types.model(
  Object.fromEntries(WideKeys.map((key) => [key, types.number]))
);

let DeepStore: any = types.model({ value: types.number });
for (let level = 1; level < DeepLevels; level++) {
  DeepStore = types.model({ value: types.number, child: DeepStore });
}

const Point = types.model({ x: types.number, y: types.number });

// `constant` and `optional` do not exist in MST with the meaning they have in MSS.
// `frozen` and `maybe` are the closest types.
const Kinds: Record<KindName, any> = {
  string: types.string,
  number: types.number,
  boolean: types.boolean,
  stringOrNumber: types.union(types.string, types.number),
  constant: types.frozen<string>(),
  frozen: types.frozen<object>(),
  maybeNull: types.maybeNull(types.string),
  optional: types.maybe(types.string),
  model: Point,
  maybeNullModel: types.maybeNull(Point),
  composedModel: types
    .compose(
      types.model({ x: types.number }),
      types.model({ y: types.number })
    )
    .views((self) => ({
      get sum() {
        return self.x + self.y;
      },
    }))
    .actions((self) => ({
      move(x: number) {
        self.x = x;
      },
    })),
  arrayOfStrings: types.array(types.string),
  arrayOfModels: types.array(Point),
};

export const library: Library = {
  createRowStore: (rows) => RowStore.create({ rows }) as any,
  createOrderStore: (orders) => OrderStore.create({ orders }) as any,
  createWideStore: (data) => WideStore.create(data) as any,
  createDeepStore: (data) => DeepStore.create(data),
  createKindStore(kind, rows) {
    const KindModel = types.model(
      Object.fromEntries(KindFields.map((field) => [field, Kinds[kind]]))
    );
    return types
      .model({ rows: types.array(KindModel) })
      .actions((self) => ({
        write(values: any[]) {
          values.forEach((value, index) => {
            for (const field of KindFields) {
              (self.rows[index] as any)[field] = value[field];
            }
          });
        },
      }))
      .create({ rows } as any) as any;
  },
  toJSON: (store: any) => getSnapshot(store),
};
