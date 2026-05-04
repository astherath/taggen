import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

const REPO_ROOT = path.resolve(import.meta.dir);

function makeSandbox(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "log-tagger-test-"));
  execSync("git init -q", { cwd: dir });
  execSync("git config user.email 'test@example.com'", { cwd: dir });
  execSync("git config user.name 'test'", { cwd: dir });
  fs.writeFileSync(path.join(dir, "used-tags.json"), "[]\n");
  fs.writeFileSync(path.join(dir, ".gitkeep"), "");
  execSync("git add -A && git commit -q -m init", { cwd: dir });
  return dir;
}

let sandbox: string;

beforeEach(() => {
  sandbox = makeSandbox();
});

afterEach(() => {
  fs.rmSync(sandbox, { recursive: true, force: true });
});

describe("gen-tag.ts", () => {
  test("prints a quoted TAG ready to splice into a call", () => {
    const out = execSync(`bun run ${path.join(REPO_ROOT, "gen-tag.ts")}`, {
      cwd: sandbox,
      encoding: "utf8",
    });
    expect(out).toMatch(/^'TAG:[A-F0-9]{5}', $/);
  });

  test("appends the tag to used-tags.json", () => {
    execSync(`bun run ${path.join(REPO_ROOT, "gen-tag.ts")}`, {
      cwd: sandbox,
      encoding: "utf8",
    });
    const stored = JSON.parse(fs.readFileSync(path.join(sandbox, "used-tags.json"), "utf8"));
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatch(/^[A-F0-9]{5}$/);
  });

  test("never produces duplicates across many runs", () => {
    for (let i = 0; i < 5; i++) {
      execSync(`bun run ${path.join(REPO_ROOT, "gen-tag.ts")}`, {
        cwd: sandbox,
        encoding: "utf8",
      });
    }
    const stored: string[] = JSON.parse(
      fs.readFileSync(path.join(sandbox, "used-tags.json"), "utf8"),
    );
    expect(stored).toHaveLength(5);
    expect(new Set(stored).size).toBe(5);
  });

  test("respects TAG_LEN env var", () => {
    const out = execSync(`bun run ${path.join(REPO_ROOT, "gen-tag.ts")}`, {
      cwd: sandbox,
      encoding: "utf8",
      env: { ...process.env, TAG_LEN: "8" },
    });
    expect(out).toMatch(/^'TAG:[A-F0-9]{8}', $/);
  });
});
