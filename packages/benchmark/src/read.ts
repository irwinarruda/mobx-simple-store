import { DeepLevels, KindFields, WideKeys } from "./data.ts";
import type { KindStore, OrderStore, RowStore } from "./types.ts";

// MST only builds the MobX object of a row when it is read for the first time, so "ready
// to use" has to include one read. The sums are returned so the engine cannot skip them.
export function readRows(store: RowStore) {
  let sum = 0;
  for (const row of store.rows) {
    sum += row.id + row.title.length + row.price + row.quantity;
    sum += row.available ? 1 : 0;
  }
  return sum;
}

export function readFirstRows(store: RowStore, count: number) {
  let sum = 0;
  for (let index = 0; index < count; index++) {
    const row = store.rows[index];
    sum += row.id + row.title.length + row.price + row.quantity;
    sum += row.available ? 1 : 0;
  }
  return sum;
}

export function readOrders(store: OrderStore) {
  let sum = 0;
  for (const order of store.orders) {
    const { customer } = order;
    const { address } = customer;
    sum += order.id + order.code.length + (order.paid ? 1 : 0);
    sum += (order.note?.length ?? 0) + order.tags[0].length;
    sum += customer.name.length + customer.email.length;
    sum += address.street.length + address.city.length;
    sum += address.location.latitude + address.location.longitude;
    for (const item of order.items) {
      sum += item.id + item.name.length + item.price * item.quantity;
    }
  }
  return sum;
}

export function readWide(store: Record<string, number>) {
  let sum = 0;
  for (const key of WideKeys) {
    sum += store[key];
  }
  return sum;
}

export function readDeep(store: any) {
  let sum = 0;
  let node = store;
  for (let level = 0; level < DeepLevels; level++) {
    sum += node.value;
    node = node.child;
  }
  return sum;
}

function readKindValue(value: any): number {
  if (value === null || value === undefined) {
    return 0;
  }
  if (typeof value !== "object") {
    return 1;
  }
  if (Array.isArray(value)) {
    let sum = 0;
    for (const item of value) {
      sum += readKindValue(item);
    }
    return sum;
  }
  return value.x + (value.y ?? value.nested.y);
}

export function readKind(store: KindStore) {
  let sum = 0;
  for (const row of store.rows) {
    for (const field of KindFields) {
      sum += readKindValue(row[field]);
    }
  }
  return sum;
}
