"""Refresh the static invoice draw from the Ministry of Finance (Python stdlib).

Usage: python scripts/update-invoice-draw.py [--html saved-official-page.html]
No web server, API key, or browser cross-origin proxy is required.
Stops without replacing the JSON if the official page layout is unrecognized.
"""
import argparse
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen

SOURCE = "https://invoice.etax.nat.gov.tw/index.html"


class DrawParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows, self.row, self.cell, self.paragraph = [], None, None, None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "tr":
            self.row = []
        elif tag == "td" and self.row is not None:
            self.cell = {"header": attrs.get("headers"), "text": "", "numbers": []}
        elif tag == "p" and self.cell is not None and "etw-tbiggest" in attrs.get("class", "").split():
            self.paragraph = ""

    def handle_data(self, data):
        if self.cell is not None:
            self.cell["text"] += data
        if self.paragraph is not None:
            self.paragraph += data

    def handle_endtag(self, tag):
        if tag == "p" and self.paragraph is not None:
            self.cell["numbers"].append(re.sub(r"\s", "", self.paragraph))
            self.paragraph = None
        elif tag == "td" and self.cell is not None:
            self.row.append(self.cell)
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def parse_draw(html):
    parser = DrawParser()
    parser.feed(html)
    # The desktop/mobile tables repeat the draw. Keep the first named row only.
    groups = {}
    for row in parser.rows:
        label = next((re.sub(r"\s", "", cell["text"]) for cell in row if cell["header"] == "th01"), None)
        numbers = next((cell["numbers"] for cell in row if cell["header"] == "th02"), [])
        if label and label not in groups:
            groups[label] = numbers
    period = re.search(r"(\d{3})年(\d{2})-(\d{2})月中獎號碼單", html)
    claim = re.search(r"領獎期間自(\d{3})年(\d{1,2})月(\d{1,2})日起至(\d{3})年(\d{1,2})月(\d{1,2})日止", html)
    if not period or not claim:
        raise ValueError("Official period or claim dates not found; JSON was not changed")
    year, start, end = map(int, period.groups())
    if start not in (1, 3, 5, 7, 9, 11) or end != start + 1:
        raise ValueError("Unexpected draw period")
    for label in ("特別獎", "特獎", "頭獎"):
        if not groups.get(label) or not all(re.fullmatch(r"[0-9]{8}", n) for n in groups[label]):
            raise ValueError(f"Invalid or missing {label}; JSON was not changed")
    extra = groups.get("增開六獎", groups.get("加開六獎", []))
    if not all(re.fullmatch(r"[0-9]{3}", n) for n in extra):
        raise ValueError("Invalid additional sixth-prize number")
    dates = list(map(int, claim.groups()))
    return {
        "schemaVersion": 1,
        "period": f"{year + 1911}-{start:02d}-{end:02d}",
        "label": f"{year + 1911} / {start:02d}–{end:02d} (ROC {year})",
        "source": SOURCE,
        "verifiedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "claimStart": f"{dates[0] + 1911}-{dates[1]:02d}-{dates[2]:02d}",
        "claimEnd": f"{dates[3] + 1911}-{dates[4]:02d}-{dates[5]:02d}",
        "superPrize": groups["特別獎"],
        "specialPrize": groups["特獎"],
        "firstPrizes": groups["頭獎"],
        "extraSixth": extra,
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--html", type=Path, help="Parse a saved official page instead of fetching")
    args = cli.parse_args()
    if args.html:
        html = args.html.read_text(encoding="utf-8")
    else:
        with urlopen(Request(SOURCE, headers={"User-Agent": "PortfolioInvoiceChecker/1.0"}), timeout=30) as response:
            html = response.read().decode("utf-8")
    draw = parse_draw(html)
    destination = Path(__file__).resolve().parent.parent / "data" / "invoice-draw.json"
    destination.write_text(json.dumps(draw, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Saved {draw['label']}: {', '.join(draw['firstPrizes'])}")
