#!/usr/bin/env bash
# rd.sh <session> <tool> '<json args>': one romdev tool call over its HTTP route.
curl -s -m 600 -X POST "http://127.0.0.1:7331/tool/$2" -H 'Content-Type: application/json' \
  -H "x-romdev-session: $1" -d "$3"
