"""Write or check a QuickBooks Online bank-rules workbook (the Export rules / Import rules file).

  make_xls.py write rows.json out.xls      rows.json: [["Rule Name","Rule Conditions","Rule Outputs"], [...], ...]
  make_xls.py dump  in.xls  rows.json      the workbook's cells as rows.json
  make_xls.py same  a.xls   b.xls          exit 0 if the two workbooks hold the same sheet name and cells

Needs xlwt and xlrd (pip install --target <dir> xlwt xlrd; PYTHONPATH=<dir>). Run with python3 -I.
Holds no data: real rule files stay private and out of the repository.
"""
import json
import sys

HEADER = ["Rule Name", "Rule Conditions", "Rule Outputs"]
SHEET = "Worksheet"


def read(path):
    import xlrd
    book = xlrd.open_workbook(path)
    if book.nsheets != 1 or book.sheet_names()[0] != SHEET:
        raise SystemExit(f"{path}: expected one sheet named {SHEET}, found {book.sheet_names()}")
    s = book.sheet_by_index(0)
    return [[str(s.cell_value(r, c)) for c in range(s.ncols)] for r in range(s.nrows)]


def write(rows, path):
    import xlwt
    if rows[0] != HEADER:
        raise SystemExit(f"first row must be {HEADER}")
    for i, r in enumerate(rows[1:], 2):
        if len(r) != 3:
            raise SystemExit(f"row {i}: three cells expected")
        json.loads(r[1]), json.loads(r[2])  # each must be JSON
        if any(len(c) > 32767 for c in r):
            raise SystemExit(f"row {i}: a cell is longer than Excel allows")
    book = xlwt.Workbook(encoding="utf-8")
    s = book.add_sheet(SHEET)
    for r, row in enumerate(rows):
        for c, v in enumerate(row):
            s.write(r, c, v)
    book.save(path)


if __name__ == "__main__":
    cmd, a, b = sys.argv[1:4]
    if cmd == "write":
        write(json.load(open(a, encoding="utf-8")), b)
        if read(b) != json.load(open(a, encoding="utf-8")):
            raise SystemExit("read-back differs from the rows written")
        print(f"wrote {b}")
    elif cmd == "dump":
        json.dump(read(a), open(b, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    elif cmd == "same":
        x, y = read(a), read(b)
        if x != y:
            for i, (p, q) in enumerate(zip(x, y)):
                if p != q:
                    print(f"row {i + 1} differs: {p} | {q}")
            raise SystemExit(f"differ ({len(x)} vs {len(y)} rows)")
        print(f"same: {len(x)} rows")
    else:
        raise SystemExit(__doc__)
