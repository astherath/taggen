#!/usr/bin/env bash
# query-loki.sh — tag query in, time-ordered nanosecond-stamped log
# lines out. The whole interface for asking Loki "show me everything
# emitted by these tags."
#
# Designed to be piped into an LLM agent: hand it a tag set, get back
# a chronological trace of one flow stitched directly to file:lines.
#
# Usage:
#   query-loki.sh '<logql>'
#
# Example:
#   LOKI_MINUTES=10 ./query-loki.sh '{tag=~"TAG:(ABC12|DEF34)"}'
#
# Required env:
#   LOKI_URL      e.g. https://loki.example.com:3100
#   LOKI_USER     basic-auth username (if your Loki is protected)
#   LOKI_KEY      basic-auth password / API key
#
# Optional env:
#   LOKI_ORG_ID   value sent as the X-Scope-OrgID header (multi-tenant Loki)
#   LOKI_MINUTES  query window in minutes (default: 30)
#   LOKI_LIMIT    max log lines returned  (default: 500)

set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: query-loki.sh '<logql query>'" >&2
  exit 1
fi

: "${LOKI_URL:?LOKI_URL is required}"
: "${LOKI_USER:?LOKI_USER is required}"
: "${LOKI_KEY:?LOKI_KEY is required}"

QUERY="$1"
MINUTES="${LOKI_MINUTES:-30}"
LIMIT="${LOKI_LIMIT:-500}"

NOW_NS=$(( $(date +%s) * 1000000000 ))
START_NS=$(( NOW_NS - MINUTES * 60 * 1000000000 ))

CURL_ARGS=(
  --silent --fail-with-body
  --get
  --url "${LOKI_URL}/loki/api/v1/query_range"
  --user "${LOKI_USER}:${LOKI_KEY}"
  --data-urlencode "query=${QUERY}"
  --data-urlencode "start=${START_NS}"
  --data-urlencode "end=${NOW_NS}"
  --data-urlencode "limit=${LIMIT}"
  --data-urlencode "direction=forward"
)

if [[ -n "${LOKI_ORG_ID:-}" ]]; then
  CURL_ARGS+=( --header "X-Scope-OrgID: ${LOKI_ORG_ID}" )
fi

curl "${CURL_ARGS[@]}"
