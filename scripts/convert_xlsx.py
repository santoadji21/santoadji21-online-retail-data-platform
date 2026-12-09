"""Konversi sekali xlsx -> CSV (semua sel teks). Pipeline tidak pernah membaca xlsx.

Pakai: uv run --project pipeline python scripts/convert_xlsx.py [xlsx] [csv]
"""

import csv
import sys
from datetime import date, datetime
from pathlib import Path

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[1]
HEADER = ["Invoice", "StockCode", "Description", "Quantity", "InvoiceDate", "Price", "Customer ID", "Country"]


def to_text(value) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, date):
        return value.strftime("%Y-%m-%d 00:00:00")
    return str(value)


def main(xlsx: Path, out: Path) -> None:
    wb = load_workbook(xlsx, read_only=True, data_only=True)
    total = 0
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh, quoting=csv.QUOTE_MINIMAL, lineterminator="\n")
        w.writerow(HEADER)
        for ws in wb.worksheets:
            rows = ws.iter_rows(values_only=True)
            header = [to_text(c) for c in next(rows)]
            assert header == HEADER, f"header sheet {ws.title} tidak sesuai: {header}"
            n = 0
            for row in rows:
                w.writerow([to_text(c) for c in row])
                n += 1
            print(f"sheet {ws.title!r}: {n} baris")
            total += n
    with out.open("r", newline="", encoding="utf-8") as fh:
        csv_rows = sum(1 for _ in csv.reader(fh)) - 1
    print(f"total: {total} baris; baris data CSV: {csv_rows}")
    assert total == csv_rows, f"total {total} != baris CSV {csv_rows}"


if __name__ == "__main__":
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data/xlsx/online_retail_II.xlsx"
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "data/online_retail_II.csv"
    main(src, dst)
