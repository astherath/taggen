# taggen

Make every log line a permalink.

`taggen` is a small CLI that gives every `logger.info|warn|error` call in
your repo a unique 5-character hex tag. The tag is written into the call
site, persisted to a registry (`used-tags.json`) that CI checks for
collisions, and used as the only stream selector when querying Loki.

```ts
// before
logger.info('starting buy');

// after taggen runs
logger.info('TAG:CC200', 'starting buy');
```

`TAG:CC200` is now a permalink to one specific file:line that emits one
specific log statement. It outlives refactors, file moves, and rewrites.

In Loki you only ever query by tag — no environment, no service name,
no log level filter:

```logql
{tag=~"TAG:(00C10|A3710|0B4A7|CC200)"}
```

A 12-line shell wrapper (`query-loki.sh`) hits Loki's `query_range` API.
Tag query in, time-ordered nanosecond-stamped log lines out. That's the
whole interface — designed to be plugged straight into an LLM agent so
it can walk a flow end-to-end, stitching every log line back to its
file:line in the registry.

## Install

```sh
bun install
```

Requires [Bun](https://bun.sh) and `git` on PATH.

## Use

```sh
# inject tags into every untagged logger call under ./src
bun run inject

# generate a single tag (mostly used internally by inject)
bun run gen

# run tests
bun test
```

Re-running `inject` is safe — calls that already start with a `TAG:`
literal are left alone, so this is fine as a pre-commit hook.

## Query Loki

`query-loki.sh` is the agent-facing interface. It expects credentials
in the environment so nothing sensitive lives in the repo:

```sh
export LOKI_URL=https://loki.example.com:3100
export LOKI_USER=...
export LOKI_KEY=...
export LOKI_ORG_ID=...           # optional, multi-tenant Loki only

LOKI_MINUTES=10 ./query-loki.sh '{tag=~"TAG:(CC200|A3710)"}'
```

Pipe through `jq` to read the lines:

```sh
LOKI_MINUTES=10 ./query-loki.sh '{tag=~"TAG:(CC200|A3710)"}' \
  | jq -r '.data.result[].values[] | .[1]'
```

## Files

| file              | role                                                   |
|-------------------|--------------------------------------------------------|
| `gen-tag.ts`      | pick a unique tag, append to `used-tags.json`          |
| `inject-tags.ts`  | scan `.ts` files, splice tags into untagged calls      |
| `used-tags.json`  | the registry (CI fails if duplicates ever land)        |
| `query-loki.sh`   | tag query in, log lines out                            |

## Configuration

Both scripts respect a couple of env vars:

| var          | default | what                                       |
|--------------|---------|--------------------------------------------|
| `TAG_PREFIX` | `TAG:`  | prefix written into the call site          |
| `TAG_LEN`    | `5`     | hex character length of the random portion |

## License

MIT.
