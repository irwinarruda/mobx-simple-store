// Reads return store values, but writes can also supply their plain data.
export interface ObservableMap<T, JSON = T, JSONWithViews = JSON>
  extends Omit<Map<string, T>, "set"> {
  set(key: string, value: JSON | T): this;
  merge(data: Record<string, JSON> | Map<string, JSON>): this;
  replace(data: Record<string, JSON> | Map<string, JSON>): this;
  toJS<I extends boolean = false>(args?: {
    includeViews?: I;
  }): Record<string, I extends true ? JSONWithViews : JSON>;
}
