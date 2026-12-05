import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const fromRoot = (path: string) => new URL(`../${path}`, import.meta.url);
const read = (path: string) => readFileSync(fromRoot(path), "utf8");

// Markdown documents named as a link target or in inline code.
function documentPaths(text: string) {
  return [...text.matchAll(/(?:\]\(|`)((?:\.{1,2}\/)?[\w./-]+\.md)(?=[)`#])/g)].map(
    (match) => match[1],
  );
}

describe.each(["README.md", "AGENTS.md"])("%s", (file) => {
  it("only names documents that exist", () => {
    const paths = documentPaths(read(file));

    expect(paths.length).toBeGreaterThan(0);
    expect(paths.filter((path) => !existsSync(fromRoot(path)))).toEqual([]);
  });
});

describe("Repository structure in README.md", () => {
  // Rebuilds the full path of each line of the tree from its indentation.
  function treePaths(text: string) {
    const block = /## Estructura del repositorio\n\n```\n([\s\S]*?)```/.exec(text)?.[1] ?? "";
    const parents: string[] = [];

    return block.split("\n").flatMap((line) => {
      const match = /^((?:│ {3}| {4})*)[├└]── (\S+)/.exec(line);
      if (!match) return [];
      const depth = match[1].length / 4;
      parents.length = depth;
      parents.push(match[2].replace(/\/$/, ""));
      return [parents.join("/")];
    });
  }

  it("only lists files and folders that exist", () => {
    const paths = treePaths(read("README.md"));

    expect(paths).toContain("logitrack_docs/docs/CONVENTIONS.md");
    expect(paths.filter((path) => !existsSync(fromRoot(path)))).toEqual([]);
  });
});
