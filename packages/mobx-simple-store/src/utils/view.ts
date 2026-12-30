import { computed, isObservableArray } from "mobx";

// The items each list had when a view returned it. The list itself is not enough: an
// action can change it before it writes the store, as in `this.rows = this.sorted.reverse()`
const returnedItems = new WeakMap<any[], any[]>();

// A view like `this.rows.filter(...)` makes a new list every time. While it has the same
// items, MobX keeps the old one and does not run whoever reads the view.
export const view = computed({
  equals(previous: any, next: any) {
    if (Object.is(previous, next)) {
      return true;
    }
    // A MobX list changes on its own, so whoever reads it needs that exact list
    if (!Array.isArray(next) || isObservableArray(next)) {
      return false;
    }
    const items = returnedItems.get(previous);
    if (items && hasSameItems(items, next) && hasSameItems(previous, next)) {
      return true;
    }
    // Another view may have returned this same list before it was changed
    if (!returnedItems.has(next)) {
      returnedItems.set(next, next.slice());
    }
    return false;
  },
});

// `every` would skip the empty places of a list like `new Array(7)`
function hasSameItems(list: any[], other: any[]) {
  return (
    list.length === other.length &&
    list.findIndex((item, index) => !Object.is(item, other[index])) < 0
  );
}
