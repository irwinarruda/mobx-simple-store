import { brotliCompressSync, gzipSync } from "node:zlib";
import { build } from "esbuild";

export const Entries = {
  "mobx-simple-store": {
    typical: `export { types, toGenerator } from "mobx-simple-store"`,
    all: `export * from "mobx-simple-store"`,
  },
  "mobx-state-tree": {
    typical: `export { types, flow, cast, getSnapshot } from "mobx-state-tree"`,
    all: `export * from "mobx-state-tree"`,
  },
  mobx: {
    typical: `export { observable, computed, action, flow, makeObservable, intercept } from "mobx"`,
    all: `export * from "mobx"`,
  },
};

export async function getSize(contents: string, external: string[]) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: import.meta.dirname },
    bundle: true,
    minify: true,
    write: false,
    format: "esm",
    external,
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const code = outputFiles[0].contents;
  return {
    minified: code.length,
    gzip: gzipSync(code, { level: 9 }).length,
    brotli: brotliCompressSync(code).length,
  };
}

export async function measureSizes() {
  const sizes: Record<string, Record<string, unknown>> = {};
  for (const [name, entries] of Object.entries(Entries)) {
    const external = name === "mobx" ? [] : ["mobx"];
    sizes[name] = {
      typical: await getSize(entries.typical, external),
      all: await getSize(entries.all, external),
    };
  }
  return sizes;
}
