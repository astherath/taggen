import { describe, expect, test } from "bun:test";
import { applyInsertions, planInsertions, startsWithTagLiteral } from "./inject-tags";

describe("startsWithTagLiteral", () => {
  test("matches single-quoted TAG literal", () => {
    const s = `'TAG:ABCDE', 'msg'`;
    expect(startsWithTagLiteral(s, 0)).toBe(true);
  });

  test("matches double-quoted TAG literal", () => {
    const s = `"TAG:00001"`;
    expect(startsWithTagLiteral(s, 0)).toBe(true);
  });

  test("matches plain template literal starting with TAG:", () => {
    const s = "`TAG:DEAD0`";
    expect(startsWithTagLiteral(s, 0)).toBe(true);
  });

  test("does not match plain string", () => {
    const s = `'hello world'`;
    expect(startsWithTagLiteral(s, 0)).toBe(false);
  });

  test("does not match template literal that interpolates first", () => {
    const s = "`${someVar} TAG:NOPE`";
    expect(startsWithTagLiteral(s, 0)).toBe(false);
  });

  test("returns false at non-string char", () => {
    const s = `someCall()`;
    expect(startsWithTagLiteral(s, 0)).toBe(false);
  });
});

describe("planInsertions", () => {
  let counter = 0;
  const fakeTag = () => `TAG:T${String(counter++).padStart(4, "0")}`;

  test("plans an insertion for an untagged logger call", () => {
    counter = 0;
    const code = `logger.info('hello world');`;
    const hits = planInsertions(code, fakeTag);
    expect(hits).toHaveLength(1);
    expect(hits[0].inserted).toBe(`'TAG:T0000', `);
  });

  test("skips already-tagged calls", () => {
    counter = 0;
    const code = `logger.info('TAG:KEEP1', 'hello');`;
    const hits = planInsertions(code, fakeTag);
    expect(hits).toHaveLength(0);
  });

  test("matches info, warn, and error", () => {
    counter = 0;
    const code = [
      `logger.info('a');`,
      `logger.warn('b');`,
      `logger.error('c');`,
    ].join("\n");
    const hits = planInsertions(code, fakeTag);
    expect(hits).toHaveLength(3);
  });

  test("does not match other logger methods", () => {
    counter = 0;
    const code = [
      `logger.debug('not auto-tagged');`,
      `logger.trace('also not auto-tagged');`,
    ].join("\n");
    const hits = planInsertions(code, fakeTag);
    expect(hits).toHaveLength(0);
  });
});

describe("applyInsertions", () => {
  test("inserts at the planned position", () => {
    const code = `logger.info('hello');`;
    const hits = planInsertions(code, () => "TAG:FIXED");
    const out = applyInsertions(code, hits);
    expect(out).toBe(`logger.info('TAG:FIXED', 'hello');`);
  });

  test("multiple insertions stay in correct positions", () => {
    let i = 0;
    const code = `logger.info('a');\nlogger.error('b');`;
    const hits = planInsertions(code, () => `TAG:T${i++}`);
    const out = applyInsertions(code, hits);
    expect(out).toBe(`logger.info('TAG:T0', 'a');\nlogger.error('TAG:T1', 'b');`);
  });

  test("preserves whitespace between paren and first arg", () => {
    const code = `logger.info(  'hello');`;
    const hits = planInsertions(code, () => "TAG:WS");
    const out = applyInsertions(code, hits);
    expect(out).toBe(`logger.info(  'TAG:WS', 'hello');`);
  });
});
