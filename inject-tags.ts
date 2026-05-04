#!/usr/bin/env bun
/**
 * inject-tags — walk a directory and inject a fresh TAG into every
 * `logger.(info|warn|error)(...)` call whose first arg isn't already
 * a TAG literal.
 *
 * Run this at commit time (or as a pre-commit hook) so every log line
 * in the repo carries a unique permalink-style tag. Tags are sourced
 * from gen-tag.ts, which writes them into used-tags.json (the registry).
 *
 * Usage:
 *   bun run inject-tags.ts <dir> [<dir>...]
 *
 * Defaults to scanning ./src if no args are passed.
 */

import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";

type Hit = { pos: number; inserted: string };

const CALL_RE = /logger\.(info|warn|error)\s*\(/g;

function isTsFile(file: string): boolean {
  return file.endsWith(".ts") && !file.endsWith(".d.ts");
}

function walk(dir: string): string[] {
  const out: string[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) out.push(...walk(p));
    else if (st.isFile() && isTsFile(p)) out.push(p);
  }
  return out;
}

function skipWs(s: string, i: number): number {
  while (i < s.length && /\s/.test(s[i])) i++;
  return i;
}

export function startsWithTagLiteral(s: string, i: number): boolean {
  const ch = s[i];
  if (ch !== "'" && ch !== '"' && ch !== "`") return false;

  let j = i + 1;
  let buf = "";
  while (j < s.length) {
    const c = s[j];
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (c === ch) break;
    if (ch === "`" && c === "$" && s[j + 1] === "{") break;
    buf += c;
    j++;
  }
  return buf.startsWith("TAG:");
}

function genTag(cwd: string): string {
  const p = spawnSync("bun", ["run", path.join(import.meta.dir, "gen-tag.ts")], {
    cwd,
    encoding: "utf8",
  });
  if (p.error) throw p.error;
  if (p.status !== 0) throw new Error(`gen-tag failed: ${p.stderr || p.stdout}`);
  const m = (p.stdout || "").match(/TAG:[A-F0-9]+/);
  if (!m) throw new Error(`Unexpected gen-tag output: ${JSON.stringify(p.stdout)}`);
  return m[0];
}

export function planInsertions(code: string, makeTag: () => string): Hit[] {
  const hits: Hit[] = [];
  CALL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = CALL_RE.exec(code))) {
    const afterParen = m.index + m[0].length;
    const p = skipWs(code, afterParen);
    if (startsWithTagLiteral(code, p)) continue;
    const tag = makeTag();
    hits.push({ pos: p, inserted: `'${tag}', ` });
  }
  return hits;
}

export function applyInsertions(original: string, hits: Hit[]): string {
  const sorted = [...hits].sort((a, b) => b.pos - a.pos);
  let out = original;
  for (const h of sorted) out = out.slice(0, h.pos) + h.inserted + out.slice(h.pos);
  return out;
}

function processFile(file: string, root: string): { changed: boolean; tags: string[] } {
  const code = fs.readFileSync(file, "utf8");
  const hits = planInsertions(code, () => genTag(root));
  if (hits.length === 0) return { changed: false, tags: [] };
  fs.writeFileSync(file, applyInsertions(code, hits), "utf8");
  return { changed: true, tags: hits.map((h) => h.inserted.match(/TAG:[A-F0-9]+/)![0]) };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const targets = args.length ? args : ["src"];
  const root = process.cwd();
  const files = targets.flatMap((d) => walk(path.resolve(root, d)));

  if (files.length === 0) {
    console.log("No .ts files found.");
    process.exit(0);
  }

  let totalFiles = 0;
  let totalEdits = 0;
  for (const f of files) {
    const res = processFile(f, root);
    if (res.changed) {
      totalFiles++;
      totalEdits += res.tags.length;
      console.log(`+ ${path.relative(root, f)}  (+${res.tags.length})`);
    }
  }
  if (totalEdits === 0) console.log("No logger calls needed tags.");
  else console.log(`\nUpdated ${totalFiles} file(s), inserted ${totalEdits} tag(s).`);
}
