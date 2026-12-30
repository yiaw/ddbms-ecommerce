#!/usr/bin/env python3
"""Tests for check_compose.py. Run: python3 -m unittest discover -s tools"""

import unittest
from pathlib import Path

from check_compose import check_config, memory_mib, parse_compose

ROOT = Path(__file__).resolve().parent.parent


def compose(shards=2, shard_count=None, pool=None, cpus=None, memory=None,
            hosts=None, depends=None, volumes=None, healthcheck=True):
    shard_count = shards if shard_count is None else shard_count
    pool = 30 // shards if pool is None else pool
    cpus = f"{1.5 / shards:.2f}" if cpus is None else cpus
    memory = f"{1536 // shards}M" if memory is None else memory
    hosts = [f"shard-{i}" for i in range(shards)] if hosts is None else hosts
    depends = [f"shard-{i}" for i in range(shards)] if depends is None else depends
    volumes = [f"shard-{i}-data" for i in range(shards)] if volumes is None else volumes
    urls = ",".join(f"postgres://ddbms:ddbms@{h}:5432/ddbms" for h in hosts)
    lines = [
        "services:",
        "  app:",
        "    build: .",
        "    environment:",
        "      PORT: 3000",
        f"      SHARD_COUNT: {shard_count}",
        f"      DATABASE_URLS: {urls}",
        f"      PG_POOL_MAX: {pool}",
        "    ports:",
        '      - "3000:3000"',
        "    depends_on:",
    ]
    for name in depends:
        lines += [f"      {name}:", "        condition: service_healthy"]
    for i in range(shards):
        lines += [
            f"  shard-{i}:",
            "    image: postgres:17-alpine",
            "    environment:",
            "      POSTGRES_DB: ddbms",
            "      POSTGRES_USER: ddbms",
            "      POSTGRES_PASSWORD: ddbms",
            "    volumes:",
            f"      - shard-{i}-data:/var/lib/postgresql/data",
        ]
        if healthcheck:
            lines += [
                "    healthcheck:",
                '      test: ["CMD-SHELL", "pg_isready -U ddbms -d ddbms"]',
            ]
        lines += [
            "    deploy:",
            "      resources:",
            "        limits:",
            f'          cpus: "{cpus}"',
            f"          memory: {memory}",
        ]
    lines.append("volumes:")
    lines += [f"  {volume}:" for volume in volumes]
    return "\n".join(lines) + "\n"


def errors_for(text, name="docker-compose.2.yml"):
    return check_config(parse_compose(name, text))


class RealRepoFilesTest(unittest.TestCase):
    def test_all_repo_compose_files_pass(self):
        paths = sorted(ROOT.glob("docker-compose*.yml"))
        self.assertEqual(
            [p.name for p in paths],
            [
                "docker-compose.1.yml",
                "docker-compose.2.yml",
                "docker-compose.3.yml",
                "docker-compose.yml",
            ],
        )
        for path in paths:
            with self.subTest(file=path.name):
                config = parse_compose(path.name, path.read_text(encoding="utf-8"))
                self.assertEqual(check_config(config), [])


class SyntheticConfigTest(unittest.TestCase):
    def test_valid_two_shard_config_passes(self):
        self.assertEqual(errors_for(compose()), [])

    def test_shard_count_mismatch_is_caught(self):
        errors = errors_for(compose(shard_count=3))
        self.assertTrue(any("SHARD_COUNT=3" in e for e in errors), errors)

    def test_filename_suffix_mismatch_is_caught(self):
        errors = errors_for(compose(), name="docker-compose.3.yml")
        self.assertTrue(any("filename says 3" in e for e in errors), errors)

    def test_database_url_host_mismatch_is_caught(self):
        errors = errors_for(compose(hosts=["shard-0", "shard-9"]))
        self.assertTrue(any("DATABASE_URLS hosts" in e for e in errors), errors)

    def test_missing_depends_on_is_caught(self):
        errors = errors_for(compose(depends=["shard-0"]))
        self.assertTrue(any("depends_on" in e for e in errors), errors)

    def test_undeclared_volume_is_caught(self):
        errors = errors_for(compose(volumes=["shard-0-data"]))
        self.assertTrue(any("declared volumes" in e for e in errors), errors)

    def test_missing_healthcheck_is_caught(self):
        errors = errors_for(compose(healthcheck=False))
        self.assertTrue(any("healthcheck" in e for e in errors), errors)

    def test_resource_budget_drift_is_caught(self):
        errors = errors_for(compose(cpus="1.00", memory="1024M"))
        self.assertTrue(any("total cpus" in e for e in errors), errors)
        self.assertTrue(any("total memory" in e for e in errors), errors)

    def test_pool_total_drift_is_caught(self):
        errors = errors_for(compose(pool=10))
        self.assertTrue(any("PG_POOL_MAX" in e for e in errors), errors)

    def test_url_credential_mismatch_is_caught_without_echoing_it(self):
        text = compose().replace(
            "postgres://ddbms:ddbms@shard-1", "postgres://ddbms:other@shard-1"
        )
        errors = errors_for(text)
        self.assertTrue(any("POSTGRES_*" in e for e in errors), errors)
        self.assertNotIn("other", " ".join(errors))


class MemoryParsingTest(unittest.TestCase):
    def test_units(self):
        self.assertEqual(memory_mib("512M"), 512)
        self.assertEqual(memory_mib("1536M"), 1536)
        self.assertEqual(memory_mib("1G"), 1024)
        self.assertEqual(memory_mib("512MiB"), 512)
        self.assertIsNone(memory_mib("lots"))


if __name__ == "__main__":
    unittest.main()
