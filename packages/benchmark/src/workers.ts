import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { build } from "esbuild";

import { LibraryNames, type ModeName, ModeNames } from "./types.ts";

const execFileAsync = promisify(execFile);
// Inside the package, so the files it generates can import the libraries
export const BuildFolder = path.join(import.meta.dirname, "..", "dist");

export type Job = {
  library: string;
  mode: ModeName;
  task: string;
  name: string;
};

// Bundled as an app would be. MobX and MST read `process.env` while they run, which is
// slow in Node and does not exist in a browser, where the bundler replaces it.
export async function buildWorkers(libraries = [...LibraryNames, "plain"]) {
  for (const library of libraries) {
    for (const mode of ModeNames) {
      await build({
        stdin: {
          contents: `
            import { library } from "./libraries/${library}.ts";
            import { work } from "./worker.ts";
            await work(library);`,
          resolveDir: import.meta.dirname,
        },
        bundle: true,
        format: "esm",
        external: ["node:*"],
        target: "esnext",
        outfile: path.join(BuildFolder, `${library}.${mode}.mjs`),
        define: {
          "process.env.NODE_ENV": JSON.stringify(mode),
          "process.env": "undefined",
        },
      });
    }
  }
}

// Every measure has its own process, so one never warms up or fills the heap of another
export async function runJob({ library, mode, task, name }: Job) {
  const { stdout } = await execFileAsync(
    process.execPath,
    [
      "--expose-gc",
      "--max-old-space-size=8192",
      path.join(BuildFolder, `${library}.${mode}.mjs`),
      task,
      name,
    ],
    { maxBuffer: 1024 ** 3 }
  );
  return JSON.parse(stdout);
}
