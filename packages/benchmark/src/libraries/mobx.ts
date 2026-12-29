import {
  action,
  computed,
  flow,
  type IObservableArray,
  makeObservable,
  observable,
  toJS,
} from "mobx";

import type {
  Customer,
  Item,
  Library,
  Order,
  Row,
} from "../types.ts";

// The control: the same stores written by hand, with no library on top of MobX.
class RowModel {
  id: number;
  title: string;
  price: number;
  quantity: number;
  available: boolean;

  constructor(row: Row) {
    this.id = row.id;
    this.title = row.title;
    this.price = row.price;
    this.quantity = row.quantity;
    this.available = row.available;
    makeObservable(this, {
      id: observable,
      title: observable,
      price: observable,
      quantity: observable,
      available: observable,
      total: computed,
      setPrice: action,
      save: flow,
    });
  }

  get total() {
    return this.price * this.quantity;
  }

  setPrice(price: number) {
    this.price = price;
  }

  *save(price: number): any {
    yield Promise.resolve();
    this.price = price;
  }

  toJSON() {
    const { id, title, price, quantity, available } = this;
    return { id, title, price, quantity, available };
  }
}

class RowStore {
  rows: IObservableArray<RowModel>;

  constructor(rows: Row[]) {
    this.rows = observable.array(
      rows.map((row) => new RowModel(row)),
      { deep: false }
    );
    makeObservable(this, {
      grandTotal: computed,
      load: action,
      clearAndLoad: action,
      raisePrices: action,
      pushOneByOne: action,
      push: action,
      insertFirst: action,
      removeAt: action,
      keepAvailable: action,
      sortByPrice: action,
    });
  }

  get grandTotal(): number {
    return this.rows.reduce((sum, row) => sum + row.total, 0);
  }

  load(rows: Row[]) {
    this.rows.replace(rows.map((row) => new RowModel(row)));
  }

  clearAndLoad(rows: Row[]) {
    this.rows.clear();
    this.load(rows);
  }

  raisePrices() {
    for (const row of this.rows) {
      row.price += 1;
    }
  }

  pushOneByOne(rows: Row[]) {
    for (const row of rows) {
      this.rows.push(new RowModel(row));
    }
  }

  push(rows: Row[]) {
    this.rows.push(...rows.map((row) => new RowModel(row)));
  }

  insertFirst(rows: Row[]) {
    this.rows.unshift(...rows.map((row) => new RowModel(row)));
  }

  removeAt(index: number, count: number) {
    this.rows.splice(index, count);
  }

  keepAvailable() {
    this.rows.replace(this.rows.filter((row) => row.available));
  }

  sortByPrice() {
    this.rows.replace(this.rows.slice().sort((a, b) => a.price - b.price));
  }

  toJSON() {
    return { rows: this.rows.map((row) => row.toJSON()) };
  }
}

class ItemModel {
  id: number;
  name: string;
  price: number;
  quantity: number;

  constructor(item: Item) {
    this.id = item.id;
    this.name = item.name;
    this.price = item.price;
    this.quantity = item.quantity;
    makeObservable(this, {
      id: observable,
      name: observable,
      price: observable,
      quantity: observable,
      subtotal: computed,
    });
  }

  get subtotal() {
    return this.price * this.quantity;
  }

  toJSON() {
    const { id, name, price, quantity } = this;
    return { id, name, price, quantity };
  }
}

class OrderModel {
  id: number;
  code: string;
  paid: boolean;
  note: string | null;
  tags: string[];
  customer: Customer;
  items: IObservableArray<ItemModel>;

  constructor(order: Order) {
    this.id = order.id;
    this.code = order.code;
    this.paid = order.paid;
    this.note = order.note;
    this.tags = order.tags;
    this.customer = order.customer;
    this.items = observable.array(
      order.items.map((item) => new ItemModel(item)),
      { deep: false }
    );
    makeObservable(this, {
      id: observable,
      code: observable,
      paid: observable,
      note: observable,
      tags: observable,
      customer: observable,
      total: computed,
      edit: action,
      setCustomer: action,
    });
  }

  get total(): number {
    return this.items.reduce((sum, item) => sum + item.subtotal, 0);
  }

  edit(city: string, quantity: number) {
    this.customer.address.city = city;
    this.items[0].quantity = quantity;
  }

  setCustomer(customer: Customer) {
    this.customer = customer;
  }

  toJSON() {
    const { id, code, paid, note, tags, customer, items } = this;
    return {
      id,
      code,
      paid,
      note,
      tags: tags.slice(),
      customer: toJS(customer),
      items: items.map((item) => item.toJSON()),
    };
  }
}

class OrderStore {
  orders: IObservableArray<OrderModel>;

  constructor(orders: Order[]) {
    this.orders = observable.array(
      orders.map((order) => new OrderModel(order)),
      { deep: false }
    );
  }

  toJSON() {
    return { orders: this.orders.map((order) => order.toJSON()) };
  }
}

export const library: Library = {
  createRowStore: (rows) => new RowStore(rows) as any,
  createOrderStore: (orders) => new OrderStore(orders) as any,
  createWideStore: (data) => observable(data),
  createDeepStore: (data) => observable(data),
  createKindStore() {
    throw new Error("MobX has no property types to compare");
  },
  toJSON: (store: any) => (store.toJSON ? store.toJSON() : toJS(store)),
};
