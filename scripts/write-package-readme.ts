import { readFileSync, writeFileSync } from "node:fs";

// npm shows the README of the package, not the one of the repository. This runs before the
// package is packed, and points the images and links to GitHub, because npm has no files.
const root = new URL("../", import.meta.url);
const repository = "irwinarruda/mobx-simple-store";
const { version } = JSON.parse(
  readFileSync(new URL("packages/mobx-simple-store/package.json", root), "utf8")
);
// The images of this version, so the page still matches them when `main` changes
const images = `https://raw.githubusercontent.com/${repository}/${version}/`;
const files = `https://github.com/${repository}/blob/main/`;

const readme = readFileSync(new URL("README.md", root), "utf8")
  // npm does not hide the image of the other theme, as GitHub does
  .replace(/^.*#gh-dark-mode-only.*\n/gm, "")
  .replaceAll("#gh-light-mode-only", "")
  .replaceAll('src="assets/', `src="${images}assets/`)
  .replace(/href="(?!https?:|#)/g, `href="${files}`)
  .replace(/\]\((?!https?:|#)/g, `](${files}`);

const relativeLinks = readme.match(/(src|href)="(?!https?:|#)[^"]*"/g);
if (relativeLinks) {
  throw new Error(
    `These links do not work on npm: ${relativeLinks.join(", ")}`
  );
}
writeFileSync(new URL("packages/mobx-simple-store/README.md", root), readme);
