# Benchmark

Compares mobx-simple-store with mobx-state-tree, and with the same stores written by hand in MobX. The results and the method are in the [main README](../../README.md#benchmarks).

`pnpm bench`, at the root, builds the library, runs every step and updates the tables and charts of the main README. The text around them is written by hand, so check it after a run. All of it takes about an hour, because times are measured one process at a time. Leave the machine alone while it runs.

To run only some steps, build first and name them:

```sh
pnpm build
pnpm -C packages/benchmark bench verify memory
pnpm -C packages/benchmark report
```

`--only` measures some scenarios again and keeps the rest, and `ROUNDS` sets how many times each one runs (8 by default, and the report needs at least 6):

```sh
ROUNDS=20 pnpm -C packages/benchmark bench time --only=sortRows,refreshRows
```

| Step | What it does |
| --- | --- |
| `verify` | Fails if two libraries end a scenario with different data |
| `size` | Bundle size |
| `types` | Cost of type checking 100 models |
| `redraws` | Rows a UI has to draw again after a refresh |
| `memory` | Heap in use after garbage collection |
| `time` | Every scenario, in milliseconds |

- `src/libraries` has one file per library, with the same stores in each. `src/scenarios.ts` has the tasks, and only uses what every library provides, so all of them run the same code.
- `results` has the raw numbers behind the README: for times, the median of each process, in milliseconds.
- The date and versions in the main README are those of the last complete `time` run, so run all of it after changing a library.
- Compare results only between runs on the same machine. Times change with the hardware; size, type instantiations and redraws do not.
