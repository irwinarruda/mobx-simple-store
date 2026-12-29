export const KindNames = [
  "string",
  "number",
  "boolean",
  "stringOrNumber",
  "constant",
  "frozen",
  "maybeNull",
  "optional",
  "model",
  "maybeNullModel",
  "composedModel",
  "arrayOfStrings",
  "arrayOfModels",
] as const;
export type KindName = (typeof KindNames)[number];

export const LibraryNames = ["mss", "mst", "mobx"] as const;
export type LibraryName = (typeof LibraryNames)[number];

export const ModeNames = ["production", "development"] as const;
export type ModeName = (typeof ModeNames)[number];

export type Row = {
  id: number;
  title: string;
  price: number;
  quantity: number;
  available: boolean;
};

export type RowModel = Row & {
  total: number;
  setPrice(price: number): void;
  save(price: number): Promise<void>;
};

export type RowStore = {
  rows: RowModel[];
  grandTotal: number;
  load(rows: Row[]): void;
  clearAndLoad(rows: Row[]): void;
  raisePrices(): void;
  pushOneByOne(rows: Row[]): void;
  push(rows: Row[]): void;
  insertFirst(rows: Row[]): void;
  removeAt(index: number, count: number): void;
  keepAvailable(): void;
  sortByPrice(): void;
};

export type Customer = {
  name: string;
  email: string;
  address: {
    street: string;
    city: string;
    location: { latitude: number; longitude: number };
  };
};

export type Item = {
  id: number;
  name: string;
  price: number;
  quantity: number;
};

export type Order = {
  id: number;
  code: string;
  paid: boolean;
  note: string | null;
  tags: string[];
  customer: Customer;
  items: Item[];
};

export type OrderModel = Order & {
  total: number;
  edit(city: string, quantity: number): void;
  setCustomer(customer: Customer): void;
};

export type OrderStore = { orders: OrderModel[] };

export type KindStore = {
  rows: Record<string, any>[];
  write(rows: Record<string, unknown>[]): void;
};

// What each library has to provide. The scenarios only use this, so all of them
// run the same benchmark code.
export type Library = {
  createRowStore(rows: Row[]): RowStore;
  createOrderStore(orders: Order[]): OrderStore;
  createWideStore(data: Record<string, number>): Record<string, any>;
  createDeepStore(data: any): any;
  createKindStore(kind: KindName, rows: Record<string, unknown>[]): KindStore;
  toJSON(store: object): any;
};
