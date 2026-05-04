#!/usr/bin/env bun
/**
 * gen-tag — pick a unique 5-char hex tag for a log line.
 *
 * Each tag is a permalink to one specific file:line that emitted one
 * specific log statement. Random hex with a prefix (default "TAG:")
 * gets inserted as the first arg of a logger call, so you can query
 * Loki / grep by exact tag instead of fuzzy-matching message strings.
 *
 * The tag is persisted to used-tags.json — that file is the registry
 * CI checks for collisions. Before storing, we also `git grep` the
 * working tree to make sure the candidate doesn't already exist.
 *
 * Output: prints `'TAG:XXXXX', ` to stdout (quoted + comma + space)
 * so inject-tags.ts can splice it directly after `logger.info(`.
 */

import { execSync } from "child_process";
import crypto from "crypto";
import fs from "fs";
import path from "path";

const PREFIX = process.env.TAG_PREFIX ?? "TAG:";
const LEN = Number(process.env.TAG_LEN ?? 5);

function repoRoot(): string {
  try {
    const out = execSync("git rev-parse --show-toplevel", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
    if (out) return out;
  } catch {}
  return process.cwd();
}

const ROOT = repoRoot();
const STORE_PATH = path.join(ROOT, "used-tags.json");

if (!fs.existsSync(STORE_PATH)) fs.writeFileSync(STORE_PATH, "[]\n");

function randomHex(len: number): string {
  return crypto
    .randomBytes(Math.ceil(len / 2))
    .toString("hex")
    .slice(0, len)
    .toUpperCase();
}

function loadUsed(): Set<string> {
  try {
    return new Set<string>(JSON.parse(fs.readFileSync(STORE_PATH, "utf8")));
  } catch {
    return new Set<string>();
  }
}

function saveUsed(set: Set<string>): void {
  const arr = Array.from(set).sort();
  fs.writeFileSync(STORE_PATH, JSON.stringify(arr, null, 2) + "\n");
}

function existsInCodebase(token: string): boolean {
  const pattern = `${PREFIX}${token}`;
  const exclude = "used-tags.json";
  try {
    execSync(`git grep -n -I -- "${pattern}" -- . ":(exclude)${exclude}"`, {
      stdio: "ignore",
      cwd: ROOT,
    });
    return true;
  } catch {
    return false;
  }
}

export function generateUnique(): string {
  const used = loadUsed();
  for (let tries = 0; tries < 5000; tries++) {
    const tag = randomHex(LEN);
    if (!used.has(tag) && !existsInCodebase(tag)) {
      used.add(tag);
      saveUsed(used);
      return `${PREFIX}${tag}`;
    }
  }
  throw new Error("Unable to generate unique tag after 5000 attempts");
}

if (import.meta.main) {
  process.stdout.write(`'${generateUnique()}', `);
}
