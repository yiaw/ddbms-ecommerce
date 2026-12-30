# Tools

## check_compose.py

Validates the 1/2/3-shard `docker-compose*.yml` configurations against
the fixed-budget contract the benchmark relies on: `SHARD_COUNT`,
`DATABASE_URLS` hosts, `depends_on`, declared volumes, `pg_isready`
healthchecks, and equal per-shard CPU/memory limits totalling
1.5 CPU / 1536 MiB (plus a fixed total connection pool of 30).

Standard library only — no Docker or YAML package needed:

```bash
python3 tools/check_compose.py            # all docker-compose*.yml in repo root
python3 tools/check_compose.py docker-compose.2.yml
python3 -m unittest discover -s tools     # tests, incl. the real compose files
```

Exit code 0 means every checked file passes; failures list each drift
found. Credential values from the compose files are compared but never
printed.
