#!/usr/bin/env python3
"""Validate the shard/replica docker-compose configurations in this repo.

The benchmark protocol only means something if every configuration
(1, 2, and 3 shards) spends the same total database resource budget
and wires the app to exactly the shards that exist. This checker reads
the compose files as plain text (standard library only, no Docker and
no YAML dependency) and fails when that contract drifts, for example:

- ``SHARD_COUNT`` does not match the number of ``shard-N`` services,
  or a ``docker-compose.N.yml`` filename disagrees with it;
- ``DATABASE_URLS`` hosts or ``depends_on`` entries do not match the
  shard services, in order;
- a shard volume is mounted but not declared (or declared unused);
- a shard has no ``pg_isready`` healthcheck, or shards disagree on
  image / ``POSTGRES_*`` settings, or the app URLs do not match them
  (values are never printed, only that they mismatch);
- per-shard CPU/memory limits are unequal, or their totals drift from
  the fixed budget (1.5 CPU, 1536 MiB) split across active shards;
- ``PG_POOL_MAX * SHARD_COUNT`` drifts from the fixed total pool (30).

Usage:
    python3 tools/check_compose.py [compose-file ...]

With no arguments it checks every ``docker-compose*.yml`` in the repo
root (the parent directory of this ``tools/`` folder). Exit code is 0
when all files pass and 1 otherwise.
"""

from __future__ import annotations

import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlparse

EXPECTED_TOTAL_CPUS = 1.5
EXPECTED_TOTAL_MEMORY_MIB = 1536
EXPECTED_TOTAL_POOL = 30
EPSILON = 1e-9


@dataclass
class ComposeConfig:
    name: str
    app_env: dict[str, str] = field(default_factory=dict)
    app_depends_on: list[str] = field(default_factory=list)
    app_ports: list[str] = field(default_factory=list)
    shards: dict[str, dict[str, str]] = field(default_factory=dict)
    shard_volumes: dict[str, list[str]] = field(default_factory=dict)
    declared_volumes: list[str] = field(default_factory=list)


def _service_blocks(text: str) -> tuple[dict[str, str], list[str]]:
    """Split compose text into per-service blocks and declared volumes.

    Only the indentation shape used by this repo's compose files is
    supported: services at two spaces under ``services:`` and volume
    names at two spaces under a top-level ``volumes:``.
    """
    services: dict[str, list[str]] = {}
    declared: list[str] = []
    section = None
    current = None
    for line in text.splitlines():
        if re.match(r"^services:\s*$", line):
            section, current = "services", None
            continue
        if re.match(r"^volumes:\s*$", line):
            section, current = "volumes", None
            continue
        if section == "services":
            match = re.match(r"^  ([A-Za-z0-9_.-]+):\s*$", line)
            if match:
                current = match.group(1)
                services[current] = []
            elif current is not None:
                services[current].append(line)
        elif section == "volumes":
            match = re.match(r"^  ([A-Za-z0-9_.-]+):", line)
            if match:
                declared.append(match.group(1))
    return {name: "\n".join(lines) for name, lines in services.items()}, declared


def _env(block: str) -> dict[str, str]:
    env = {}
    in_env = False
    for line in block.splitlines():
        if re.match(r"^    environment:\s*$", line):
            in_env = True
            continue
        if in_env:
            match = re.match(r"^      ([A-Z_]+):\s*(.+?)\s*$", line)
            if match:
                env[match.group(1)] = match.group(2).strip("\"'")
            elif line.strip() and not line.startswith("      "):
                in_env = False
    return env


def parse_compose(name: str, text: str) -> ComposeConfig:
    blocks, declared = _service_blocks(text)
    config = ComposeConfig(name=name, declared_volumes=declared)
    app = blocks.get("app", "")
    config.app_env = _env(app)
    config.app_depends_on = re.findall(r"^      (shard-\d+):\s*$", app, re.M)
    config.app_ports = re.findall(r'^\s+-\s+"?(\d+:\d+)"?\s*$', app, re.M)
    for service, block in blocks.items():
        if not re.fullmatch(r"shard-\d+", service):
            continue
        info = _env(block)
        image = re.search(r"^    image:\s*(\S+)\s*$", block, re.M)
        info["image"] = image.group(1) if image else ""
        cpus = re.search(r'^\s+cpus:\s*"?([\d.]+)"?\s*$', block, re.M)
        info["cpus"] = cpus.group(1) if cpus else ""
        memory = re.search(r"^\s+memory:\s*(\S+)\s*$", block, re.M)
        info["memory"] = memory.group(1) if memory else ""
        info["healthcheck"] = "pg_isready" if "pg_isready" in block else ""
        config.shards[service] = info
        config.shard_volumes[service] = re.findall(
            r"^\s+-\s+([A-Za-z0-9_.-]+):/var/lib/postgresql/data\s*$", block, re.M
        )
    return config


def memory_mib(value: str) -> float | None:
    match = re.fullmatch(r"([\d.]+)\s*([KMGT]?i?B?)?", value.strip(), re.I)
    if not match:
        return None
    amount = float(match.group(1))
    unit = (match.group(2) or "B").upper().replace("IB", "").rstrip("B")
    factor = {"": 1 / 1024 / 1024, "K": 1 / 1024, "M": 1, "G": 1024, "T": 1024 * 1024}
    return amount * factor.get(unit, 1)


def check_config(config: ComposeConfig) -> list[str]:
    errors: list[str] = []
    shard_names = sorted(config.shards, key=lambda s: int(s.split("-")[1]))
    expected_names = [f"shard-{i}" for i in range(len(shard_names))]
    if shard_names != expected_names:
        errors.append(f"shard services {shard_names} are not contiguous from shard-0")
    if not shard_names:
        return errors + ["no shard-N services found"]

    raw_count = config.app_env.get("SHARD_COUNT", "")
    if not raw_count.isdigit():
        errors.append(f"SHARD_COUNT is missing or not an integer: {raw_count!r}")
        shard_count = len(shard_names)
    else:
        shard_count = int(raw_count)
        if shard_count != len(shard_names):
            errors.append(
                f"SHARD_COUNT={shard_count} but {len(shard_names)} shard services exist"
            )
    suffix = re.search(r"docker-compose\.(\d+)\.ya?ml$", config.name)
    if suffix and int(suffix.group(1)) != shard_count:
        errors.append(
            f"filename says {suffix.group(1)} shards but SHARD_COUNT={shard_count}"
        )

    urls = [u for u in config.app_env.get("DATABASE_URLS", "").split(",") if u]
    hosts = [urlparse(u).hostname or "" for u in urls]
    if hosts != shard_names:
        errors.append(f"DATABASE_URLS hosts {hosts} do not match shards {shard_names}")
    if config.app_depends_on != shard_names:
        errors.append(
            f"app depends_on {config.app_depends_on} does not match shards {shard_names}"
        )
    if "3000:3000" not in config.app_ports:
        errors.append(f"app does not publish 3000:3000 (found {config.app_ports})")

    pool = config.app_env.get("PG_POOL_MAX", "")
    if not pool.isdigit() or int(pool) * shard_count != EXPECTED_TOTAL_POOL:
        errors.append(
            f"PG_POOL_MAX={pool!r} x {shard_count} shards != fixed total pool "
            f"{EXPECTED_TOTAL_POOL}"
        )

    mounted = [v for name in shard_names for v in config.shard_volumes.get(name, [])]
    for name in shard_names:
        if config.shard_volumes.get(name) != [f"{name}-data"]:
            errors.append(
                f"{name} mounts {config.shard_volumes.get(name)} instead of [{name}-data]"
            )
    if sorted(config.declared_volumes) != sorted(mounted):
        errors.append(
            f"declared volumes {sorted(config.declared_volumes)} do not match "
            f"mounted volumes {sorted(mounted)}"
        )

    reference = config.shards[shard_names[0]]
    for key in ("image", "POSTGRES_DB", "POSTGRES_USER", "POSTGRES_PASSWORD"):
        values = {config.shards[name].get(key, "") for name in shard_names}
        if len(values) != 1 or "" in values:
            errors.append(f"shards disagree on or miss {key}")
    for name in shard_names:
        if not config.shards[name].get("healthcheck"):
            errors.append(f"{name} has no pg_isready healthcheck")
    for url in urls:
        parsed = urlparse(url)
        if (
            parsed.username != reference.get("POSTGRES_USER")
            or parsed.password != reference.get("POSTGRES_PASSWORD")
            or parsed.path.lstrip("/") != reference.get("POSTGRES_DB")
        ):
            errors.append("a DATABASE_URLS entry does not match POSTGRES_* settings")
            break

    cpus = []
    memories = []
    for name in shard_names:
        info = config.shards[name]
        try:
            cpus.append(float(info["cpus"]))
        except (KeyError, ValueError):
            errors.append(f"{name} has no numeric cpus limit")
        mib = memory_mib(info.get("memory", ""))
        if mib is None:
            errors.append(f"{name} has no parseable memory limit: {info.get('memory')!r}")
        else:
            memories.append(mib)
    if len(cpus) == len(shard_names):
        if max(cpus) - min(cpus) > EPSILON:
            errors.append(f"per-shard cpus limits are unequal: {cpus}")
        if abs(sum(cpus) - EXPECTED_TOTAL_CPUS) > EPSILON:
            errors.append(
                f"total cpus {sum(cpus)} != fixed budget {EXPECTED_TOTAL_CPUS}"
            )
    if len(memories) == len(shard_names):
        if max(memories) - min(memories) > EPSILON:
            errors.append(f"per-shard memory limits are unequal (MiB): {memories}")
        if abs(sum(memories) - EXPECTED_TOTAL_MEMORY_MIB) > EPSILON:
            errors.append(
                f"total memory {sum(memories)} MiB != fixed budget "
                f"{EXPECTED_TOTAL_MEMORY_MIB} MiB"
            )
    return errors


def summarize(config: ComposeConfig) -> str:
    cpus = sum(float(i["cpus"]) for i in config.shards.values() if i.get("cpus"))
    memory = sum(memory_mib(i.get("memory", "")) or 0 for i in config.shards.values())
    return (
        f"{config.name}: {len(config.shards)} shard(s), "
        f"total {cpus:.2f} CPU / {memory:.0f} MiB, "
        f"pool {config.app_env.get('PG_POOL_MAX', '?')} per shard"
    )


def main(argv: list[str]) -> int:
    if argv:
        paths = [Path(arg) for arg in argv]
    else:
        root = Path(__file__).resolve().parent.parent
        paths = sorted(root.glob("docker-compose*.yml"))
    if not paths:
        print("no docker-compose*.yml files found", file=sys.stderr)
        return 1
    failed = False
    for path in paths:
        try:
            text = path.read_text(encoding="utf-8")
        except OSError as exc:
            print(f"FAIL {path}: cannot read ({exc.strerror})")
            failed = True
            continue
        config = parse_compose(path.name, text)
        errors = check_config(config)
        if errors:
            failed = True
            print(f"FAIL {path.name}")
            for error in errors:
                print(f"  - {error}")
        else:
            print(f"OK   {summarize(config)}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
