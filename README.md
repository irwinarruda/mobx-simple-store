<p align="center">
  <img src="assets/mss-logo.svg" alt="MSS" width="112">
</p>

<h1 align="center">Mobx Simple Store</h1>

<h3 align="center">The model tree you like from mobx-state-tree,<br>on plain MobX, in about 5 kB.</h3>

<p align="center">
  <a href="https://www.npmjs.com/package/mobx-simple-store"><img src="https://img.shields.io/npm/v/mobx-simple-store?color=2E9E44&labelColor=0D1117" alt="npm version"></a>
  <a href="https://github.com/irwinarruda/mobx-simple-store/actions/workflows/tests.yml"><img src="https://img.shields.io/github/actions/workflow/status/irwinarruda/mobx-simple-store/tests.yml?branch=main&label=tests&labelColor=0D1117" alt="Test status"></a>
  <a href="License"><img src="https://img.shields.io/badge/license-MIT-2E9E44?labelColor=0D1117" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/MobX-6%20%C2%B7%207-E6EAEF?labelColor=0D1117" alt="MobX 6 and 7">
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#the-same-store-in-both">Syntax</a> ·
  <a href="#guide">Guide</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
  <a href="#pros-and-cons">Pros and cons</a> ·
  <a href="#coming-from-mobx-state-tree">Coming from MST</a>
</p>

<p align="center">
  <img src="assets/benchmark-overview-dark.svg#gh-dark-mode-only" alt="Four comparisons of mobx-simple-store and mobx-state-tree. MSS is smaller, and for 10,000 rows that are created and read it is faster and uses less memory. MST redraws 100 rows after a refresh where MSS redraws all 10,000." width="860">
  <img src="assets/benchmark-overview-light.svg#gh-light-mode-only" alt="Four comparisons of mobx-simple-store and mobx-state-tree. MSS is smaller, and for 10,000 rows that are created and read it is faster and uses less memory. MST redraws 100 rows after a refresh where MSS redraws all 10,000." width="860">
</p>

Mobx Simple Store (MSS) is a small layer on top of [MobX](https://mobx.js.org). You describe your data once with `types.model`, and you get a reactive store that takes plain JSON, gives plain JSON back, and has its TypeScript types worked out for you.

I was a heavy user of [mobx-state-tree](https://mobx-state-tree.js.org/intro/welcome) (MST) and loved how it organizes a store. What I did not love was how it slows down with a lot of data ([#1683](https://github.com/mobxjs/mobx-state-tree/issues/1683), [#440](https://github.com/mobxjs/mobx-state-tree/issues/440)). MobX itself was not the problem, so MSS keeps the part I used every day and leaves out the rest: snapshots, patches, runtime type checks and a tree that knows its parents.

You give up real features for that, and MST is still faster at some things. Both are [measured](#benchmarks) and [listed](#pros-and-cons) below.

## Install

```sh
npm install mobx mobx-simple-store
```

```ts
import { types } from "mobx-simple-store";

const Counter = types.model({ count: types.number }).actions({
  increment() {
    this.count++;
  },
});

const counter = Counter.create({ count: 0 });
counter.increment(); // anything that observes counter.count runs again
```

## The same store in both

**With mobx-state-tree**

```ts
const Car = types
  .model({
    name: types.string,
    price: types.number,
    discount: types.maybeNull(types.number),
  })
  .views((self) => ({
    get finalPrice() {
      return self.price - (self.discount ?? 0);
    },
  }))
  .actions((self) => ({
    setPrice(price: number) {
      self.price = price;
    },
  }));

const Garage = types
  .model({ cars: types.array(Car) })
  .actions((self) => ({
    fetchCars: flow(function* () {
      self.cars = cast(yield* toGenerator(api.getCars()));
    }),
  }));
```

**With mobx-simple-store**

```ts
const Car = types
  .model({
    name: types.string,
    price: types.number,
    discount: types.maybeNull(types.number),
  })
  .views({
    get finalPrice() {
      return this.price - (this.discount ?? 0);
    },
  })
  .actions({
    setPrice(price: number) {
      this.price = price;
    },
  });

const Garage = types.model({ cars: types.array(Car) }).actions({
  *fetchCars() {
    this.cars = cast(yield* toGenerator(api.getCars()));
  },
});
```

The models read the same. The functions are plain objects that use `this`, so there is no `self` to pass around, and an async action is a generator method with nothing to wrap it in.

## Guide

### Models

A model describes the data. `create` takes JSON in that shape and returns a store.

```ts
import { types, type ParseJSON, type ParseModel } from "mobx-simple-store";

const Car = types.model({
  name: types.string,
  price: types.number,
  tags: types.array(types.string),
  note: types.maybeNull(types.string),
});

type CarJSON = ParseJSON<typeof Car>; // the plain data
type CarModel = ParseModel<typeof Car>; // the store, with views and actions

const car = Car.create({ name: "Fusca", price: 9000, tags: ["blue"] });
car.toJS(); // back to plain JSON
```

Every model and list has `toJS`. TypeScript only asks for a `!` where you can also assign plain JSON: on a list, as in `garage.cars.toJS!()`, and on a model without views or actions that is inside another one or typed as a `ParseModel`.

| Type | What it holds |
| --- | --- |
| `types.string`, `types.number`, `types.boolean` | A value |
| `types.stringOrNumber` | Either one, for ids that come both ways |
| `types.model({ … })` | Another model |
| `types.array(type)` | A list of values or models |
| `types.maybeNull(type)` | The type, `null` or `undefined` |
| `types.optional(type)` | The type or `undefined` |
| `types.frozen<T>()` | Any value except `null` or `undefined`, with the TypeScript type you give it. Replace it to update the screen: MobX does not see edits inside it |
| `types.constant<T>()` | A value that MobX does not observe |
| `types.compose(A, B, …)` | One model with everything from the others |

A model can hold itself, for folders or comments. Write that property as a getter, and give a return type to the views that go down the tree:

```ts
const Folder = types
  .model({
    name: types.string,
    get folders() {
      return types.array(Folder);
    },
  })
  .views({
    get count(): number {
      return this.folders.reduce((sum, folder) => sum + folder.count, 1);
    },
  });
```

Creating a model without required data throws, with the path to it: `[mobx-simple-store] Error at /cars[0]: Missing data for property "price"`. Writing incomplete JSON throws the same way and changes nothing, even when the missing data is deep inside it, because everything is checked before anything is written.

What a write does depends on what you give it:

- **Plain JSON** updates the model that is already there, so whoever holds it sees the new values. A list keeps being the same list, and its rows are matched by their `id`, as described below.
- **A model or list from a store** is copied into a new one. That is why swapping works: `[list[0], list[1]] = [list[1], list[0]]`.
- **A reordered or filtered list** assigned back to itself keeps the same models.
- **The items a list already has**, in the same order, change nothing, so nothing is drawn again. This includes `types.frozen` objects edited in place: put a new object in the list instead.

When you assign JSON to a list, a row whose `id` is already there is updated in place, wherever it moved to, and only what changed is written. So a refresh draws again only the rows that changed. The `id` is any property with that name, except a view. A row without one, or with a `null` one, is kept only if the data in its place is equal, also the JSON and dates inside a `types.frozen` (up to 1,000 objects in each), and becomes a new model otherwise. So does a row with a `types.constant` that changed.

```ts
const Product = types.model({ id: types.number, price: types.number });
const shop = types
  .model({ products: types.array(Product) })
  .create({ products: [{ id: 1, price: 10 }] });

const [selected] = shop.products;
shop.products = [{ id: 2, price: 5 }, { id: 1, price: 12 }];
selected.price; // 12, and it is now shop.products[1]
```

This also means that a refresh writes over a row that somebody holds:

- **Every component that reads a row must be an `observer`**, not only the one that draws the list. The row is still the same object, so a component that is not one keeps the old values, and `useMemo(…, [row])` does not run again.
- **A form that edits the row itself** loses what the user typed. Let it edit a copy: assigning `selected` to a property like `draft: types.maybeNull(Product)` makes one.
- **To undo a write or compare with it**, save `shop.products.toJS!()` before it. The models you saved with `slice()` are the ones that change.

Only an assignment matches rows. `push`, `splice` and the other methods of the list always create new models from JSON.

A list also has three methods from MobX. They are always there, and need the same `!` in TypeScript as `toJS`: `garage.cars.clear!()`, `garage.cars.remove!(car)` and `garage.cars.replace!(json)`.

Two things to know about the data:

- **Ids should be unique within a list.** The list always ends with the right data, but when an `id` repeats, a row that somebody holds can receive the values of another one.
- **An object from JSON is always a new object**, even with the same content. So what reads one in a `types.frozen` runs again on every refresh, and one in a `types.constant` makes a new row each time.

### Views and actions

Views are getters that MobX caches while something observes them. A view can also be a function with arguments, which is reactive but not cached. Actions change the state. Functions can use each other through `this`, in any order, even inside the same block.

```ts
const Counter = types.model({ count: types.number });

const DoubleCounter = Counter.views({
  get double() {
    return this.count * 2;
  },
}).actions({
  incrementTwice() {
    this.increment(2);
  },
  increment(amount: number) {
    this.count += amount;
  },
});
// Counter still has no actions or views
```

`.views()` and `.actions()` return a new model, so always use the returned one.

TypeScript needs some help in two cases:

- A function that sometimes returns `this`, or returns a copy like `{ ...this }`, needs an explicit return type.
- Assigning JSON to a model that has views or actions needs `cast(json)`, because the JSON has neither. TypeScript still checks the JSON against that model, and `cast<any>(json)` turns the check off. `push` takes JSON as it is.

### Async actions

Write a generator and call it as an async function. Every step after a `yield*` is still inside the action, and `toGenerator` keeps the type of the promise.

```ts
import { cast, toGenerator, types } from "mobx-simple-store";

const Garage = types
  .model({ cars: types.array(Car), loading: types.boolean })
  .actions({
    *fetchCars() {
      this.loading = true;
      try {
        this.cars = cast(yield* toGenerator(api.getCars()));
      } finally {
        this.loading = false;
      }
    },
  });

const garage = Garage.create({ cars: [], loading: false });
await garage.fetchCars();
```

### Composition

Small models can hold what many stores repeat, and `types.compose` puts them together.

```ts
const Loading = types.model({ loading: types.boolean }).actions({
  setLoading(loading: boolean) {
    this.loading = loading;
  },
});

const Garage = types
  .compose(Loading, types.model({ cars: types.array(Car) }))
  .actions({
    *fetchCars() {
      this.setLoading(true);
      try {
        this.cars = cast(yield* toGenerator(api.getCars()));
      } finally {
        this.setLoading(false);
      }
    },
  });
```

I keep data models without actions and put the actions in a **controller**, a model like `Garage` that holds the data and drives one part of the UI.

### One store for the app

`createStore` returns a function that creates the store the first time it is called and gives the same one back after that.

```ts
import { createStore } from "mobx-simple-store";

export const useGarage = createStore({
  model: Garage,
  initialData: { cars: [], loading: false },
  windowPropertyName: "garage", // optional: window.garage, to look at it in the console
});
```

With React, wrap the component in `observer` from [`mobx-react-lite`](https://github.com/mobxjs/mobx/tree/main/packages/mobx-react-lite), and it draws again when the data it reads changes:

```tsx
import { observer } from "mobx-react-lite";

export const Cars = observer(() => {
  const garage = useGarage();
  return (
    <button onClick={() => garage.fetchCars()}>
      {garage.loading ? "Loading…" : `${garage.cars.length} cars`}
    </button>
  );
});
```

[`packages/sandbox`](packages/sandbox) has a small app.

## Benchmarks

Both libraries run the same stores, the same data and the same tasks, and a check proves that they end with the same result before anything is timed. A third version, written by hand with MobX classes and no library, shows how much of each number is MobX itself.

<!-- benchmark:environment -->

Measured on 2026-12-29 with mobx-simple-store 1.7.0, mobx-state-tree 9.0.5, MobX 7.1.9, TypeScript 6.0.3 and Node 24.24.0, on a 2-core Neoverse-N1 (linux arm64).

<!-- /benchmark:environment -->

<!-- benchmark:summary -->

Of 26 tasks, MSS is faster in **23** and MST in **3**.

<!-- /benchmark:summary -->

- **MSS is usually 5 to 40 times faster.** Sorting, filtering and replacing large lists is where MST falls even further behind.
- **Exporting JSON goes both ways.** For a flat list of 10,000 rows, MSS is faster when every row changed. After one change the two are close, and MST can be ahead. When nothing changed, only a little did in nested data, or nothing has read the store yet, MST is far faster, because it reuses the JSON of every part that is still the same.
- **Both redraw only what changed.** After a refresh where 100 of 10,000 rows changed, a UI draws 100 rows again. On a screen, that can matter more than everything else here.
- **MSS uses about nine times less memory** for a list you read, and about three times less for one you never read.
- **MSS also beats MobX by hand** in most tasks. For each object, `makeObservable` also makes an administration with a map of its observables. MSS keeps only the observables, and makes the rest when you give the object to a MobX function.

### Speed

<p align="center">
  <img src="assets/benchmark-speed-dark.svg#gh-dark-mode-only" alt="How many times faster each library is, task by task. MSS is ahead in most, usually by 2 to 5 times, and by far more when large lists are sorted or filtered. MST is ahead when rows are created and never read, when a list is refreshed with few changes, and when JSON is exported after one change." width="860">
  <img src="assets/benchmark-speed-light.svg#gh-light-mode-only" alt="How many times faster each library is, task by task. MSS is ahead in most, usually by 2 to 5 times, and by far more when large lists are sorted or filtered. MST is ahead when rows are created and never read, when a list is refreshed with few changes, and when JSON is exported after one change." width="860">
</p>

Each line to the right is ten times faster than the one before. The thin line on each bar is its 95% range: how much the result moves with the noise between runs.

**Where MST falls behind.** When you assign a sorted or filtered list, MST searches the old items one by one to find the match for each new one, so twice the rows is about four times the work. Pushing one at a time, or assigning different rows, is slow for another reason: each write copies the whole list of children. MSS goes through the list once: a model that is already there stays, JSON updates the row with the same `id`, and anything else becomes a new row.

You can avoid much of this in MST: clear the list before you assign different rows, and sort in a view instead of reordering the stored list.

**Where MST is ahead.** It keeps the JSON it exported and reuses every part that is still valid. MSS builds all of the JSON again each time, and each result is yours to edit, except `types.frozen` values, which are the same objects as in the store.

<details>
<summary><strong>Every time, with its 95% range</strong></summary>

<!-- benchmark:time -->

| Time, lower is better | MSS | MST | Faster (95% range) | MobX by hand |
| --- | ---: | ---: | ---: | ---: |
| Create 1,000 rows and read them | 31 ms | 86 ms | **MSS 2.8×** (2.6–2.9) | 17 ms |
| Create 10,000 rows and read them | 212 ms | 599 ms | **MSS 2.8×** (2.7–2.9) | 104 ms |
| Create 100,000 rows and read them | 2.1 s | 5.2 s | **MSS 2.5×** (2.4–2.5) | 1.0 s |
| Create 10,000 rows without reading them | 206 ms | 86 ms | **MST 2.4×** (2.2–2.5) | 95 ms |
| Create 1,000 complex orders (7 models each) and read them | 134 ms | 386 ms | **MSS 2.9×** (2.8–3.0) | 77 ms |
| Create 10 objects with 1,000 properties and read them | 23 ms | 66 ms | **MSS 2.9×** (2.9–3.0) | 21 ms |
| Create 20 trees with 100 levels and read them | 19 ms | 39 ms | **MSS 2.0×** (1.9–2.1) | 7.2 ms |
| Read every property of 10,000 rows | 9.5 ms | 29 ms | **MSS 3.1×** (2.9–3.4) | 5.2 ms |
| Change 10,000 rows in one action | 8.1 ms | 40 ms | **MSS 4.9×** (4.3–5.4) | 4.8 ms |
| Change 10,000 rows, one action each | 9.6 ms | 75 ms | **MSS 7.8×** (7.0–8.3) | 5.3 ms |
| Run 10,000 async actions | 78 ms | 289 ms | **MSS 3.7×** (3.7–3.8) | 73 ms |
| Edit two nested values in 1,000 orders | 6.0 ms | 19 ms | **MSS 3.1×** (2.9–3.3) | 3.7 ms |
| Replace a nested object with JSON in 1,000 orders | 8.8 ms | 37 ms | **MSS 4.3×** (4.1–4.5) | 14 ms |
| Change 50 rows while a total of 10,000 is observed | 230 ms | 396 ms | **MSS 1.7×** (1.5–1.9) | 142 ms |
| Change 10,000 rows, each with its own observer | 38 ms | 92 ms | **MSS 2.4×** (2.2–2.6) | 36 ms |
| Push 10,000 rows, one at a time | 224 ms | 2.9 s | **MSS 13×** (12.6–13.8) | 106 ms |
| Push 10,000 rows in one call | 193 ms | 537 ms | **MSS 2.8×** (2.8–2.8) | 92 ms |
| Insert 100 rows at the start of 10,000 | 4.0 ms | 12 ms | **MSS 3.1×** (2.9–3.4) | 1.1 ms |
| Remove 100 rows from the middle of 10,000 | 0.095 ms | 5.4 ms | **MSS 57×** (51.6–59.1) | 0.042 ms |
| Filter 10,000 rows down to half | 9.9 ms | 2.7 s | **MSS 276×** (260.0–284.2) | 4.5 ms |
| Sort 10,000 rows by price | 59 ms | 5.6 s | **MSS 94×** (88.4–97.3) | 51 ms |
| Refresh 10,000 rows with JSON where 1% changed | 190 ms | 155 ms | **MST 1.2×** (1.2–1.2) | 86 ms |
| Assign 10,000 different rows over 10,000 | 192 ms | 6.5 s | **MSS 34×** (32.2–34.6) | 87 ms |
| The same, clearing the list first | 190 ms | 690 ms | **MSS 3.6×** (3.6–3.7) | 86 ms |
| Export 10,000 rows to JSON after changing all of them | 21 ms | 52 ms | **MSS 2.5×** (2.3–2.6) | 6.6 ms |
| Export 10,000 rows to JSON after changing one | 21 ms | 4.9 ms | **MST 4.2×** (3.7–5.0) | 7.4 ms |

<!-- /benchmark:time -->

</details>

<details>
<summary><strong>Development mode, where MST also checks types</strong></summary>

<!-- benchmark:development -->

| In development mode | MSS | MST | Faster (95% range) |
| --- | ---: | ---: | ---: |
| Create 10,000 rows and read them | 272 ms | 757 ms | **MSS 2.8×** (2.7–2.9) |
| Change 10,000 rows in one action | 8.0 ms | 41 ms | **MSS 5.1×** (4.5–5.9) |
| Change 10,000 rows, one action each | 10 ms | 79 ms | **MSS 7.6×** (7.3–8.4) |
| Refresh 10,000 rows with JSON where 1% changed | 223 ms | 199 ms | **MST 1.12×** (1.08–1.14) |

<!-- /benchmark:development -->

</details>

### Memory

<!-- benchmark:memory -->

| Heap in use, lower is better | MSS | MST | Smaller | MST, unread | MobX by hand |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1,000 rows | 4.5 MB | 7.5 MB | **MSS 1.7×** | 2.6 MB | 2.1 MB |
| 10,000 rows | 44.8 MB | 73.7 MB | **MSS 1.6×** | 25.7 MB | 20.5 MB |
| 100,000 rows | 449.4 MB | 734.2 MB | **MSS 1.6×** | 256.2 MB | 206.3 MB |
| 1,000 complex orders | 25.6 MB | 38.9 MB | **MSS 1.5×** | 14.8 MB | 11.7 MB |
| 10 objects with 1,000 properties | 2.4 MB | 4.8 MB | **MSS 2.0×** | 4.8 MB | 1.7 MB |
| 20 trees with 100 levels | 5.5 MB | 5.8 MB | **MSS 1.1×** | 2.1 MB | 1.5 MB |

<!-- /benchmark:memory -->

MST only creates its own tree nodes at first. Once something reads a row, it also builds its MobX object, with the views and actions, and keeps both. A row of MSS is one object with an observable for each value, and it shares the views and actions with the other rows.

### Every property type

MSS is ahead or level for every type. `frozen` holds the object you give it as a single value in both libraries, so what is inside it costs nothing extra.

<details>
<summary><strong>All 13 types</strong></summary>

10,000 properties of each type, on 1,000 models. The × is how many times faster, or how many times less memory. Bytes are per property.

<!-- benchmark:kinds -->

| Property type | Create and read | Write and read back | Memory | Bytes, MSS / MST |
| --- | ---: | ---: | ---: | ---: |
| `string` | **MSS 2.3×** (2.3–2.4) | **MSS 3.6×** (3.5–3.7) | **MSS 1.5×** | 473 / 716 |
| `number` | **MSS 2.3×** (2.2–2.3) | **MSS 3.7×** (3.5–3.9) | **MSS 1.6×** | 456 / 709 |
| `boolean` | **MSS 2.4×** (2.3–2.6) | **MSS 3.8×** (3.7–4.0) | **MSS 1.6×** | 444 / 692 |
| `stringOrNumber` (`union` in MST) | **MSS 2.5×** (2.4–2.6) | **MSS 3.9×** (3.8–4.1) | **MSS 1.5×** | 465 / 699 |
| `constant` (`frozen` in MST) | **MSS 4.8×** (4.7–5.0) | not writable | **MSS 2.5×** | 285 / 715 |
| `frozen` | **MSS 2.2×** (2.2–2.4) | **MSS 3.8×** (3.7–3.9) | **MSS 1.5×** | 516 / 762 |
| `maybeNull(string)` | **MSS 2.7×** (2.5–2.9) | **MSS 4.2×** (4.0–4.4) | **MSS 1.6×** | 456 / 710 |
| `optional(string)` (`maybe` in MST) | **MSS 2.6×** (2.4–2.7) | **MSS 4.0×** (3.9–4.1) | **MSS 1.5×** | 459 / 709 |
| `model` | **MSS 2.2×** (2.1–2.2) | **MSS 4.8×** (4.7–5.0) | **MSS 1.1×** | 3,252 / 3,573 |
| `maybeNull(model)` | **MSS 2.3×** (2.2–2.4) | **MSS 2.6×** (2.5–2.6) | about the same | 2,035 / 2,122 |
| `compose`, with a view and an action | **MSS 2.0×** (2.0–2.1) | **MSS 4.8×** (4.5–4.9) | **MSS 1.1×** | 4,146 / 4,720 |
| `array(string)` | **MSS 3.4×** (3.2–3.5) | **MSS 8.1×** (7.8–8.4) | **MSS 2.3×** | 1,589 / 3,596 |
| `array(model)` | **MSS 2.2×** (2.2–2.2) | **MSS 3.7×** (3.7–3.8) | **MSS 1.4×** | 6,496 / 9,091 |

<!-- /benchmark:kinds -->

</details>

### Package size

<!-- benchmark:size -->

| Bundle size, without MobX | MSS | MST | Smaller |
| --- | ---: | ---: | ---: |
| What a typical store imports, minified | 6.4 kB | 68.3 kB | **MSS 11×** |
| What a typical store imports, gzip | 2.4 kB | 19.8 kB | **MSS 8.3×** |
| What a typical store imports, brotli | 2.2 kB | 17.8 kB | **MSS 8.2×** |
| The whole library, gzip | 2.5 kB | 23.2 kB | **MSS 9.3×** |

<!-- /benchmark:size -->

Both need MobX, which adds about 12 kB gzipped to MSS and 14 kB to MST, because MST uses more of it.

### TypeScript

<!-- benchmark:types -->

| Type checking 100 models | MSS | MST | Less work |
| --- | ---: | ---: | ---: |
| Type instantiations | 70,393 | 73,209 | 4% apart |
| Time in the checker | 0.84 s | 1.07 s | **MSS 1.3×** (1.2–1.3) |

<!-- /benchmark:types -->

The same 100 models written for each library, with one `.actions` block each. TypeScript does about the same work for both. An extra `.actions` block costs more in MSS than in MST, so with two blocks each MST comes out slightly ahead in instantiations.

### How it is measured

- **One process per measurement.** Each timed task of each library runs alone in a new Node process, at least 8 times (6 in development mode), in a random order, so one library never warms up the engine for the other and a slow moment of the machine does not fall on only one.
- **Warm-up first, garbage collection outside the clock.** Each process throws away its first runs, then keeps the median of the rest. Tasks slower than 1.5 seconds keep a single run per process.
- **Ranges, not only one number.** The 95% range comes from drawing the runs again at random, 10,000 times (a bootstrap). When it includes 1×, the table says there is no clear difference.
- **Bundled like an app.** Production mode, with `process.env` replaced at build time. MST checks it on every write, which is slow in Node and does not happen in a browser.
- **Idiomatic MST.** Rows have a `types.identifierNumber`, so MST can match them when a list is refreshed. That index has a cost: without it, MST creates unread rows about three times faster and uses about 12% less memory, but a refresh takes seconds. No winner changes.
- **Lazy creation counted.** MST builds the MobX object of a row when it is first read, so every task that adds rows also reads them once. Creating without reading has its own line.
- **Memory is the heap still in use** after garbage collection, not the peak. It barely changes between runs, so each case runs twice, and the one with 100,000 rows once.
- **Redraws are counted, not timed.** A row counts when it became a new object, or when what observes its price ran again. No browser is involved.

What it does not cover: other engines (Safari, Hermes in React Native), rendering in a browser, and MST features that MSS does not have. I wrote one of the two libraries, so do not take my word for it. The code and the raw results are in [`packages/benchmark`](packages/benchmark). This runs everything and updates the tables and charts on this page, in about an hour:

```sh
pnpm install
pnpm bench
```

## Pros and cons

### mobx-simple-store

**Pros**

- **Fast with a lot of data.** Usually 5 to 40 times faster than MST, and much more when large lists are sorted, filtered or replaced.
- **Tiny.** About 5 kB gzipped, against about 20 kB, and no dependencies besides MobX.
- **Refreshes keep the same objects.** New JSON updates the rows that changed, matched by their `id`, and leaves the rest alone, so only those draw again.
- **Less memory**, about nine times less for a list you read.
- **Less syntax.** Plain objects with `this`, no `self`, and generator methods instead of `flow`.
- **Functions see each other** in the same block, in any order, with their types.
- **The same behavior in development and production**, including the errors for missing data.
- **Easy to read.** The whole source fits in one sitting, and what you get is a normal object with MobX observables. MobX functions like `observe`, `intercept` and `isObservable` work on it.

**Cons**

- **Rows are matched only by a property named `id`.** In a list whose models have another key, or none, a row that changed becomes a new model, and so does every row after one that was inserted.
- **No runtime validation.** Missing data throws, but a `price` that arrives as `"abc"` is stored as it is. So is a `null` you assign to `price` directly, and then `create` and other models refuse that JSON.
- **A failed action is not undone.** One write with missing data changes nothing, but what the action wrote before it stays.
- **Fewer types.** No map, enumeration, literal, general union, date, identifier or reference, and an array cannot hold another array directly.
- **No default values.** `types.optional` means "can be `undefined`", not "has a default" as in MST.
- **No snapshots, patches, middleware, lifecycle hooks or access to the parent**, so undo and time travel are yours to build.
- **Actions lose `this` when you pull them out.** `const { setPrice } = car` breaks; call `car.setPrice()`.
- **State is not protected.** You can change it outside an action. MobX only warns in development, and only while something observes the value.
- **`toJS` is not reactive.** It is an action, so `autorun(() => store.toJS())` runs only once. `JSON.stringify(store)` is reactive and exports the same data.
- **`types.frozen` values are shared, not copied.** What `toJS` exports, and a copy of a model, hold the same object as the store, so edits inside it show up in all of them, without updating the screen. A `Map` or `Set` in it becomes `{}` in `JSON.stringify`, so turn it into an array before you save it.
- **Small project.** One maintainer and a small community.

### mobx-state-tree

**Pros**

- **Refreshes keep the same objects.** With an identifier, new JSON updates the rows that changed and leaves the rest alone, so only those draw again.
- **Snapshots are cached.** Exporting after a small change reuses everything that did not change.
- **Runtime type checks** in development, with clear errors, and on demand in production with `typecheck` or `Model.is`.
- **Undo, time travel and sync** can be built on its patches, snapshots and middleware.
- **A real tree.** References by id, `getParent`, `getRoot`, lifecycle hooks and dependency injection.
- **More types**: maps, enumerations, unions, literals, dates, defaults, refinements and custom types.
- **Protected state.** Changing it outside an action throws.
- **Mature.** About 7,000 stars and 190,000 to 340,000 downloads a week in December 2026, with full documentation.

**Cons**

- **Slow with large lists.** Sorting or filtering 10,000 stored rows takes seconds.
- **Slower to write.** Every change goes through the tree, its middleware and its patches, even if you use none of them.
- **More memory** once the data is read.
- **About four times bigger** in the bundle.
- **More to write.** Every block is a function that takes `self`, async actions need `flow`, and in TypeScript the functions of one block only see each other through `this` or local functions.
- **Checks are off in production** unless you call them or set `ENABLE_TYPE_CHECK=true`, so what fails in development can pass there.
- **A tree has rules.** An object can only live in one place, and touching one that was removed logs a warning.

### Which one to use

- **Use MSS** when you load a lot of data, read and edit it often, care about bundle size, and want MobX with a clear structure and little else.
- **Use MST** when you need undo, references, validation or patches.
- **Use MobX alone** when you want no library on top of it and are happy to write the classes.

## Coming from mobx-state-tree

| mobx-state-tree | mobx-simple-store |
| --- | --- |
| `.views((self) => ({ … }))` | `.views({ … })`, with `this` |
| `.actions((self) => ({ … }))` | `.actions({ … })`, with `this` |
| `flow(function* () { … })` | `*method() { … }` |
| `getSnapshot(store)` | `store.toJS()` |
| `applySnapshot(store.child, json)` | `this.child = cast(json)` inside an action |
| `Instance<typeof Model>` | `ParseModel<typeof Model>` |
| `SnapshotIn<typeof Model>` | `ParseJSON<typeof Model>` |
| `types.maybe(type)` | `types.optional(type)` |
| `types.optional(type, value)` | No defaults: pass the value to `create` |
| `types.union(types.string, types.number)` | `types.stringOrNumber` |
| `types.identifier` | `types.string` or `types.number`, in a property named `id` |
| `types.reference` | `types.string` or `types.number`, and look it up yourself |
| `types.enumeration("Size", ["s", "m"])` | `types.frozen<"s" \| "m">()`, checked only by TypeScript |

## Roadmap

I want to keep this library small. MST is more popular and better maintained, and if it gets fast enough there will be less reason for this one.

- [x] unit tests
- [x] `types.constant` and `types.frozen`
- [x] `.toJS` on models and arrays
- [ ] `types.enum`
- [ ] `types.map`
- [x] lint and format, with Biome
- [ ] compatibility with mobx-state-tree through `types.frozen`

## Contributing

Issues and pull requests are welcome. You need Node 24 and pnpm 9:

```sh
pnpm install
pnpm test
pnpm dev     # the library and the sandbox, rebuilt as you edit
pnpm lint:fix
pnpm gates   # tests, build and quality gates, in under a minute
pnpm bench   # every benchmark; about an hour, so leave the machine alone
```

Every pull request gets a comment with its quality gates: bundle size, memory, rows drawn again, TypeScript work, lines and complexity of the code, and code without a test, each next to its value on `main`. Speed is not one of them, because the machines that run them are never equally fast. When a gate fails, it says what it protects and how to accept the change on purpose. The limits are in [`scripts/gates/budgets.ts`](scripts/gates/budgets.ts).

## License

[MIT](License), © Irwin Arruda.

## More from Irwin

- [favo](https://github.com/irwinarruda/favo-cli): every AI subscription you have, on every computer you own.
- [The Chatbot](https://github.com/irwinarruda/the-chatbot-v2): a personal AI assistant on WhatsApp and the web.
