import { toGenerator, types } from "mobx-simple-store";

import { DeepLevels, KindFields, WideKeys } from "../data.ts";
import type { Customer, KindName, Library, Row } from "../types.ts";

const RowModel = types
  .model({
    id: types.number,
    title: types.string,
    price: types.number,
    quantity: types.number,
    available: types.boolean,
  })
  .views({
    get total() {
      return this.price * this.quantity;
    },
  })
  .actions({
    setPrice(price: number) {
      this.price = price;
    },
    *save(price: number) {
      yield* toGenerator(Promise.resolve());
      this.price = price;
    },
  });

const RowStore = types
  .model({ rows: types.array(RowModel) })
  .views({
    get grandTotal(): number {
      return this.rows.reduce((sum, row) => sum + row.total, 0);
    },
  })
  .actions({
    load(rows: Row[]) {
      this.rows = rows as any;
    },
    clearAndLoad(rows: Row[]) {
      (this.rows as any).clear();
      this.rows = rows as any;
    },
    raisePrices() {
      for (const row of this.rows) {
        row.price += 1;
      }
    },
    pushOneByOne(rows: Row[]) {
      for (const row of rows) {
        this.rows.push(row);
      }
    },
    push(rows: Row[]) {
      this.rows.push(...rows);
    },
    insertFirst(rows: Row[]) {
      this.rows.unshift(...rows);
    },
    removeAt(index: number, count: number) {
      this.rows.splice(index, count);
    },
    keepAvailable() {
      this.rows = this.rows.filter((row) => row.available) as any;
    },
    sortByPrice() {
      this.rows = this.rows.slice().sort((a, b) => a.price - b.price) as any;
    },
  });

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
    id: types.number,
    name: types.string,
    price: types.number,
    quantity: types.number,
  })
  .views({
    get subtotal() {
      return this.price * this.quantity;
    },
  });

const OrderModel = types
  .model({
    id: types.number,
    code: types.string,
    paid: types.boolean,
    note: types.maybeNull(types.string),
    tags: types.array(types.string),
    customer: CustomerModel,
    items: types.array(ItemModel),
  })
  .views({
    get total(): number {
      return this.items.reduce((sum, item) => sum + item.subtotal, 0);
    },
  })
  .actions({
    edit(city: string, quantity: number) {
      this.customer.address.city = city;
      this.items[0].quantity = quantity;
    },
    setCustomer(customer: Customer) {
      this.customer = customer as any;
    },
  });

const OrderStore = types.model({ orders: types.array(OrderModel) });

const WideStore = types.model(
  Object.fromEntries(WideKeys.map((key) => [key, types.number]))
);

let DeepStore: any = types.model({ value: types.number });
for (let level = 1; level < DeepLevels; level++) {
  DeepStore = types.model({ value: types.number, child: DeepStore });
}

const Point = types.model({ x: types.number, y: types.number });

const Kinds: Record<KindName, unknown> = {
  string: types.string,
  number: types.number,
  boolean: types.boolean,
  stringOrNumber: types.stringOrNumber,
  constant: types.constant<string>(),
  frozen: types.frozen<object>(),
  maybeNull: types.maybeNull(types.string),
  optional: types.optional(types.string),
  model: Point,
  maybeNullModel: types.maybeNull(Point),
  composedModel: types
    .compose(
      types.model({ x: types.number }),
      types.model({ y: types.number })
    )
    .views({
      get sum() {
        return this.x + this.y;
      },
    })
    .actions({
      move(x: number) {
        this.x = x;
      },
    }),
  arrayOfStrings: types.array(types.string),
  arrayOfModels: types.array(Point),
};

export const library: Library = {
  createRowStore: (rows) => RowStore.create({ rows }) as any,
  createOrderStore: (orders) => OrderStore.create({ orders }) as any,
  createWideStore: (data) => WideStore.create(data) as any,
  createDeepStore: (data) => DeepStore.create(data),
  createKindStore(kind, rows) {
    const KindModel: any = types.model(
      Object.fromEntries(KindFields.map((field) => [field, Kinds[kind]]))
    );
    return types
      .model({ rows: types.array(KindModel) })
      .actions({
        write(values: any[]) {
          values.forEach((value, index) => {
            for (const field of KindFields) {
              (this.rows[index] as any)[field] = value[field];
            }
          });
        },
      })
      .create({ rows } as any) as any;
  },
  toJSON: (store: any) => store.toJS(),
};
