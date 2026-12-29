import { build } from "esbuild";
import { brotliCompressSync, gzipSync } from "node:zlib";

const Entries = {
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

async function getSize(name: string, contents: string) {
  const { outputFiles } = await build({
    stdin: { contents, resolveDir: import.meta.dirname },
    bundle: true,
    minify: true,
    write: false,
    format: "esm",
    external: name === "mobx" ? [] : ["mobx"],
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
    sizes[name] = {
      typical: await getSize(name, entries.typical),
      all: await getSize(name, entries.all),
    };
  }
  return sizes;
}
