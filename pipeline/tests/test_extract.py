import csv
import hashlib
import json
import uuid

import pytest

from retail_pipeline import extract, storage

HEADER = ["Invoice", "StockCode", "Description", "Quantity", "InvoiceDate", "Price", "Customer ID", "Country"]


class FakeStore:
    def __init__(self):
        self.objects: dict[str, bytes] = {}
        self.puts: list[str] = []

    def put_bytes(self, key, data):
        self.objects[key] = data
        self.puts.append(key)

    def get_bytes(self, key):
        return self.objects[key]

    def exists(self, key):
        return key in self.objects


@pytest.fixture
def fake(monkeypatch):
    f = FakeStore()
    monkeypatch.setattr(storage, "put_bytes", f.put_bytes)
    monkeypatch.setattr(storage, "get_bytes", f.get_bytes)
    monkeypatch.setattr(storage, "exists", f.exists)
    return f


def write_csv(path, rows):
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(HEADER)
        w.writerows(rows)
    return path


ROWS = [
    ["489434", "85123A", "WHITE HANGING HEART", "12", "2009-12-01 07:45:00", "6.95", "13085", "United Kingdom"],
    ["489435", "22350", "CAT BOWL", "12", "2009-12-01 07:46:00", "2.10", "", "France"],
]


@pytest.fixture
def zip_file(tmp_path):
    p = tmp_path / "src.zip"
    p.write_bytes(b"zipbytes")
    return p


def test_extract_is_idempotent(fake, tmp_path, zip_file):
    csv_path = write_csv(tmp_path / "a.csv", ROWS)
    first = extract.extract_to_bronze(csv_path, zip_file, "2026-01-01")
    assert first["skipped"] is False
    snapshot = dict(fake.objects)
    puts_after_first = len(fake.puts)

    second = extract.extract_to_bronze(csv_path, zip_file, "2026-01-01")
    assert second["skipped"] is True
    assert fake.objects == snapshot
    assert len(fake.puts) == puts_after_first
    assert second["key"] == "bronze/online_retail_ii/ingest_date=2026-01-01/online_retail_ii.csv"


def test_different_content_same_ingest_date_raises(fake, tmp_path, zip_file):
    extract.extract_to_bronze(write_csv(tmp_path / "a.csv", ROWS), zip_file, "2026-01-01")
    changed = write_csv(tmp_path / "b.csv", ROWS[:1])
    with pytest.raises(ValueError):
        extract.extract_to_bronze(changed, zip_file, "2026-01-01")


def test_rows_match_csv(fake, tmp_path, zip_file):
    csv_path = write_csv(tmp_path / "a.csv", ROWS)
    res = extract.extract_to_bronze(csv_path, zip_file, "2026-01-01")
    assert res["rows"] == len(ROWS)


def test_meta_contents(fake, tmp_path, zip_file):
    csv_path = write_csv(tmp_path / "a.csv", ROWS)
    res = extract.extract_to_bronze(csv_path, zip_file, "2026-01-01")
    meta = json.loads(fake.objects["bronze/online_retail_ii/ingest_date=2026-01-01/_meta.json"])
    assert meta == {
        "csv_sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
        "zip_sha256": hashlib.sha256(b"zipbytes").hexdigest(),
        "rows": 2,
        "ingest_date": "2026-01-01",
    }
    assert res["csv_sha256"] == meta["csv_sha256"]
    assert extract.sha256_file(zip_file) == meta["zip_sha256"]


def test_description_with_comma_and_quote_survives(fake, tmp_path, zip_file):
    tricky = ["489436", "85123A", 'MUG, "LARGE"\nsecond line', "1", "2009-12-01 08:00:00", "1.00", "1", "Spain"]
    csv_path = write_csv(tmp_path / "q.csv", [tricky])
    res = extract.extract_to_bronze(csv_path, zip_file, "2026-01-01")
    assert res["rows"] == 1
    stored = fake.objects[res["key"]]
    assert stored == csv_path.read_bytes()
    rows = list(csv.reader(stored.decode().splitlines(keepends=True)))
    assert rows[1][2] == tricky[2]


@pytest.mark.integration
def test_roundtrip_on_minio(tmp_path, zip_file):
    csv_path = write_csv(tmp_path / "a.csv", ROWS)
    d = f"test-{uuid.uuid4().hex}"
    keys = []
    try:
        first = extract.extract_to_bronze(csv_path, zip_file, d)
        keys = [first["key"], first["key"].replace("online_retail_ii.csv", "_meta.json")]
        assert all(storage.exists(k) for k in keys)
        assert storage.get_bytes(first["key"]) == csv_path.read_bytes()
        assert extract.extract_to_bronze(csv_path, zip_file, d)["skipped"] is True
    finally:
        from retail_pipeline.config import Settings

        for k in keys:
            storage.get_s3().delete_object(Bucket=Settings.from_env().minio_bucket, Key=k)
