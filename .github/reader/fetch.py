#!/usr/bin/env python3
"""Reads the real conditions and writes app/data/live.json, the one file the app and the web version read.

Two sources, a handful of small requests per run:
  the mountain's own site    one page, the Mountain Report, which also carries the red alert bar. Their cache
                             serves it, so it makes their server do no work. The newest posts are read again
                             after 6 hours, the season calendar after 12 and the events page after a day.
  National Weather Service   the hourly and 7-day forecast for the ski area's forecast cell, once an hour
GitHub runs this every 30 minutes through the day and every 2 hours overnight (see mountain-report.yml) and
the app reads the file it saves. The iPhone app reads the report page itself only when that file has gone old.

Staff type the report by hand, so every reading here can fail. A part that cannot be read is left out and
named in "missing"; the app then keeps its sample value for that part.

    python3 fetch.py                 fetch and write app/data/live.json
    python3 fetch.py --all           also refresh the calendar, events and news now
    python3 fetch.py --page x.html   read a saved copy of the report page (no request to the mountain)
    python3 fetch.py --out x.json    write somewhere else, and keep the good parts of what is already there
"""
import colorsys, datetime, gzip, html, json, pathlib, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

SITE = "https://www.mtashland.com/wp-json/wp/v2"
REPORT = "https://www.mtashland.com/mountain-report/"
NWS = "https://api.weather.gov/gridpoints/MFR/108,61"
OUT = pathlib.Path(__file__).resolve().parents[2] / "app" / "data" / "live.json"
AGENT = "mountain-conditions-reader/0.1 (concept app, low volume)"


def get_page(url):
    req = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
        return (gzip.decompress(raw) if r.headers.get("Content-Encoding") == "gzip" else raw).decode("utf-8", "replace")


def get(url):
    return json.loads(get_page(url))


# ---------- The Mountain Report page

def visible(markup):
    """Drop the rows and columns staff have hidden (old summer copy lives in them), then flatten to lines."""
    m = html.unescape(markup).replace("”", '"').replace("″", '"').replace("“", '"')
    rows = re.split(r"(?=\[vc_row[ \]])", m)
    keep = []
    for row in rows:
        head = row[: row.find("]") + 1]
        if 'visibility="hidden"' in head or 'disable_element="yes"' in head:
            continue
        cols = re.split(r"(?=\[vc_column[ \]])", row)
        keep.append("".join(c for c in cols if 'visibility="hidden"' not in c[: c.find("]") + 1]))
    m = "".join(keep)
    m = re.sub(r"<(style|script)[\s\S]*?</\1>", "", m)
    m = m.replace("\r", " ").replace("\n", " ")
    m = re.sub(r"</td>", " | ", m)
    m = re.sub(r"</(tr|p|div|h\d|li)>|<br\s*/?>|\[/?vc_[^\]]*\]|\[/?vcex[^\]]*\]", "\n", m)
    m = re.sub(r"<[^>]+>", "", m)
    m = re.sub(r"[ \t\xa0]+", " ", m)
    return [line.strip(" |") for line in m.split("\n") if line.strip(" |")]


def number(lines, label):
    """The figure printed just above a label, e.g. 13" over "24-Hour Snowfall"."""
    for i, line in enumerate(lines):
        if line.lower() == label.lower() and i > 0:
            m = re.fullmatch(r'(\d+(?:\.\d+)?)\s*"?', lines[i - 1])
            if m:
                return round(float(m.group(1)))
    return None


def after(lines, heading, stop):
    """The paragraph under a heading, up to the next known heading."""
    for i, line in enumerate(lines):
        if line.lower() == heading.lower():
            out = []
            for nxt in lines[i + 1:]:
                if nxt == "Status Update":
                    continue
                if any(nxt.lower().startswith(s.lower()) for s in stop):
                    break
                out.append(nxt)
            return " ".join(out).strip() or None
    return None


LIFTS = {"first act": "first-act", "sonnet": "sonnet", "lithia": "lithia", "comer": "comer", "windsor": "windsor", "ariel": "ariel"}
STATES = [("hold", "hold"), ("closed", "closed"), ("expected", "expected"), ("delay", "expected"), ("open", "open")]


def state(words):
    w = words.lower()
    return next((s for key, s in STATES if key in w), "closed")


def read_report(markup):
    lines = visible(markup)
    missing = []
    report = {}

    stamp = next((l for l in lines if re.match(r"Updated [A-Z][a-z]+ \d", l)), None)
    report["updated"] = stamp
    if not stamp:
        missing.append("updated time")

    # The morning note: everything between the sponsor line and the Snow Report block.
    try:
        start = next(i for i, l in enumerate(lines) if "brought to you by" in l) + 1
        end = next(i for i, l in enumerate(lines) if i > start and (l.startswith("This page is updated") or l.startswith("Updated ")))
        note = [l for l in lines[start:end] if len(l) > 40]
        # Staff put a headline over the note: "A Powder Day! Mt. Ashland is open today, Thursday". Its first sentence will do.
        over = re.search(r'vc_cta3-content-header"><h2[^>]*>(.*?)</h2>', markup, re.S)
        over = plain(over.group(1)) if over else ""
        report["headline"] = re.split(r"(?<!\bMt\.)(?<=[.!?])\s", over)[0] or None
        report["body"] = [l for l in note if l != over]
        if not note:
            missing.append("morning note")
    except StopIteration:
        missing.append("morning note")

    snow = {"h24": number(lines, "24-Hour Snowfall"), "d7": number(lines, "7-Day Snowfall"), "season": number(lines, "Season Snowfall")}
    report["snow"] = snow
    base = {"lower": number(lines, "Lower Mountain"), "mid": number(lines, "Mid-Mountain"), "summit": number(lines, "Summit")}
    report["depth"] = base
    missing += [f"snow {k}" for k, v in snow.items() if v is None] + [f"depth {k}" for k, v in base.items() if v is None]

    stops = ["Road Conditions", "Ski Surface", "Chairlift Status", "The Access Road is maintained", "We do recommend"]
    report["surface"] = after(lines, "Ski Surface", stops)
    report["road"] = after(lines, "Road Conditions", stops)

    lifts, uphill = {}, None
    for line in lines:
        cells = [c.strip() for c in line.split("|")]
        if len(cells) == 2:
            name = next((k for k in LIFTS if cells[0].lower().startswith(k)), None)
            if name:
                lifts[LIFTS[name]] = {"state": state(cells[1]), "words": re.sub(r" [-–] ", " to ", clock_words(cells[1]))}
            elif cells[0].lower().startswith("uphill access"):
                uphill = cells[1]
    report["uphill"] = uphill
    report["parks"] = next((l for l in lines if re.match(r"Lupine Terrain Park:", l)), None)
    report["youth"] = after(lines, "Youth Competitive Programs Terrain Closures", ["Ski Trail Status Report", "Sonnet & Lithia Terrain Pods"])
    if len(lifts) < 6:
        missing.append("lift status")

    runs = {}
    for line in lines:
        cells = [c.strip() for c in line.split("|")]
        if len(cells) == 3 and cells[1] == "" and cells[0] not in ("Run",) and len(cells[0]) < 40:
            words = cells[2]
            low = words.lower()
            runs[cells[0]] = {"open": "closed" not in low and low != "", "groomed": "groom" in low, "words": words}
    # The chutes sit in a table of their own shape: the name on one line, its status on the next.
    for name, words in zip(lines, lines[1:]):
        if re.fullmatch(r"Chute \d", name) and re.fullmatch(r"(?i)open|closed|groomed", words):
            runs[name] = {"open": words.lower() != "closed", "groomed": words.lower() == "groomed", "words": words}
    if len(runs) < 43:
        missing.append("run status")
    return report, lifts, runs, missing


# ---------- The red bar across the top of the mountain's pages

def read_bar(page):
    """Staff type it into a plugin, which leaves its settings in the page. None when the bar is off."""
    m = re.search(r"var tpbr_settings\s*=\s*(\{.*?\});", page, re.S)
    if not m:
        raise ValueError("the alert bar's settings are not in the page")
    bar = json.loads(m.group(1))
    title = plain(bar.get("message") or "")
    if bar.get("status") != "active" or not title:
        return None
    link = bar.get("button_url") or ""
    good = is_green(bar.get("color"))
    return {"title": title, "link": link if link.startswith("https://") else None, "good": good, "dayOnly": good or only_parking(title)}


def is_green(color):
    """Staff pick the bar's color: green for good news, red for a warning. Anything else counts as a warning."""
    m = re.fullmatch(r"#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})", (color or "").strip().lower())
    if not m:
        return False
    hue, strength, light = colorsys.rgb_to_hsv(*(int(part, 16) / 255 for part in m.groups()))
    return 75 <= hue * 360 <= 170 and strength > 0.2 and light > 0.15


BEYOND_TODAY = (r"tomorrow|tonight|overnight|week|(mon|tues|wednes|thurs|fri|satur|sun)day|holiday|new year|christmas|morning|\d|"
                r"\b(jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)([a-z]*)\b|will|until")
NOT_PARKING = (r"road|clos|cancel|delay|weather|wind|storm|snow|ice|icy|chain|tire|plow|lift|chair|power|water|danger|hazard|"
               r"emergency|accident|avalanche|evacuat|fire|warning|caution|patrol|access")


def only_parking(title):
    """A note about parking space today means nothing once the mountain closes. When in doubt, no."""
    words = title.lower()
    return bool(re.search(r"\bpark(ing|ed)?\b|\blots?\b", words)) and not re.search(BEYOND_TODAY + "|" + NOT_PARKING, words)


# ---------- National Weather Service

def read_weather():
    with ThreadPoolExecutor() as pool:
        hourly, daily, raw = [pool.submit(get, NWS + part) for part in ("/forecast/hourly", "/forecast", "")]
    hourly, daily = hourly.result()["properties"]["periods"], daily.result()["properties"]["periods"]
    mph = lambda s: int(re.search(r"(\d+) mph", s or "0 mph").group(1)) if re.search(r"(\d+) mph", s or "") else 0
    compass = {"N": "north", "S": "south", "E": "east", "W": "west", "NE": "northeast", "NW": "northwest", "SE": "southeast", "SW": "southwest"}
    wind_from = lambda d: compass.get(d, compass.get((d or "")[-2:], (d or "").lower()))

    def clock(iso):
        t = datetime.datetime.fromisoformat(iso)
        return t.strftime("%-I %p")

    now = hourly[0]
    hours = [{"time": clock(p["startTime"]), "temp": p["temperature"], "sky": p["shortForecast"], "wind": mph(p["windSpeed"])}
             for p in hourly[1:25:3]]

    def snow(text):
        m = re.search(r"[Nn]ew snow accumulation of ([^.]+?) possible", text or "")
        if not m:
            return "No new snow"
        amount = m.group(1).replace("around ", "").replace("inches", "in").replace("inch", "in").replace("less than", "Under")
        return f"{amount} of snow"

    days = []
    for i, p in enumerate(daily):
        if not p["isDaytime"]:
            continue
        night = daily[i + 1] if i + 1 < len(daily) else None
        date = datetime.datetime.fromisoformat(p["startTime"])
        days.append({"name": date.strftime("%A, %b %-d"), "high": p["temperature"], "low": night["temperature"] if night else None,
                     "sky": p["shortForecast"], "snow": snow(p["detailedForecast"])})
    # The numbers behind the words: snowfall, gusts and snow level for the next 24 hours.
    inches24 = gust = level = None
    try:
        grid = raw.result()["properties"]
        start = datetime.datetime.now(datetime.timezone.utc)
        end = start + datetime.timedelta(hours=24)

        def upcoming(name):
            for v in grid[name]["values"]:
                t = datetime.datetime.fromisoformat(v["validTime"].split("/")[0])
                if start - datetime.timedelta(hours=6) < t < end and v["value"] is not None:
                    yield v["value"]

        inches24 = round(sum(upcoming("snowfallAmount")) / 25.4)
        gusts = list(upcoming("windGust"))
        gust = round(max(gusts) * 0.621371) if gusts else None
        levels = list(upcoming("snowLevel"))
        level = round(levels[0] * 3.28084 / 100) * 100 if levels else None
    except Exception:
        pass

    return {
        "source": "National Weather Service forecast for the ski area",
        "snow24": inches24, "gust": gust, "snowLevelFt": level,
        "now": {"temp": now["temperature"], "wind": mph(now["windSpeed"]), "windFrom": wind_from(now["windDirection"]), "windCode": now["windDirection"], "sky": now["shortForecast"]},
        "nextSnow": snow(daily[0]["detailedForecast"]),
        "hours": hours, "days": days[:7],
    }


# ---------- The slow things: season calendar, events, news

def plain(markup):
    text = html.unescape(re.sub(r"<[^>]+>", " ", html.unescape(markup)))
    return re.sub(r"\s+", " ", re.sub(r"\[/?vc[^\]]*\]", "", text)).strip()


def shorten(text, limit=200):
    """Whole sentences where they fit, otherwise cut at a word."""
    if len(text) <= limit:
        return text
    cut = text[:limit]
    stop = max([m.start() for m in re.finditer(r"(?<!\bMt)[.!?] ", cut)] or [-1])
    return cut[: stop + 1] if stop > 60 else cut[: cut.rfind(" ")].rstrip(",;:") + "…"


def clock_words(text):
    """8:00am, 9am and the page's own 3:oopm all become 8 AM, 9 AM, 3 PM."""
    text = re.sub(r":oo(?=\s*[ap]m)", ":00", text)
    return re.sub(r"(\d{1,2})(:\d\d)?\s*([ap])m\b",
                  lambda m: m.group(1) + ("" if m.group(2) in (None, ":00") else m.group(2)) + f" {m.group(3).upper()}M", text)


def read_schedule(markup):
    """The Winter Operating Schedule page: month tables whose cell colors are explained by a key."""
    m = html.unescape(markup)
    calendar, key = m.split("Calendar Key", 1)
    kinds, colors = {}, {}
    for color, words in re.findall(r'<td[^>]*bgcolor="(#\w+)"[^>]*>(.*?)</td>', key.split("</table>")[0], re.S):
        words = plain(words)
        low = words.lower()
        kind = "closed" if "closed" in low else "twilight" if "twilight" in low else "holiday" if "holiday" in low else "open"
        span = re.search(r"(\d+(?::\d\d)?[ap]m)\s*[-–]\s*(\d+(?::\d\d)?[ap]m)", low)
        kinds[kind] = clock_words(f"{span.group(1)} to {span.group(2)}") if span else "Closed"
        colors[color.lower()] = kind

    days = {}
    parts = re.split(r"<h3[^>]*>\s*([A-Z][a-z]+ \d{4})\s*</h3>", calendar)
    for title, table in zip(parts[1::2], parts[2::2]):
        month = datetime.datetime.strptime(title, "%B %Y")
        for row in re.findall(r"<tr>(.*?)</tr>", table, re.S):
            for column, (attrs, cell) in enumerate(re.findall(r"<td([^>]*)>(.*?)</td>", row, re.S)):
                number = re.fullmatch(r"\d{1,2}", plain(cell))
                color = re.search(r'bgcolor="(#\w+)"', attrs)
                if not number or not color:
                    continue
                date = month.replace(day=int(number.group(0)))
                if (date.weekday() + 1) % 7 != column:
                    raise ValueError(f"{date:%B %-d} is in the wrong weekday column")
                days[date.strftime("%Y-%m-%d")] = colors[color.group(1).lower()]
    if len(days) < 60 or "open" not in kinds:
        raise ValueError("the calendar does not look like a calendar")

    places = []
    for line in visible(key):
        m = re.match(r"(Lodges|Tickets|Siskiyou|Equipment|Gem|Bold|T-Bar|All Lifts)([^:]*):\s*(.+)", line)
        if m:
            words = clock_words(m.group(3)).replace(" – ", " to ").rstrip(".")
            places.append({"name": (m.group(1) + m.group(2)).strip(), "hours": words})
    return {"kinds": kinds, "days": dict(sorted(days.items())), "places": places}


def whole(block, title):
    """The event's whole description, a paragraph at a time. The copy written for search engines is complete."""
    try:
        text = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', block, re.S).group(1))["description"]
    except (AttributeError, KeyError, ValueError):
        return []
    text = re.sub(r"<li[^>]*>", "\n• ", text)
    text = re.sub(r"</(p|div|h\d|li|ul|ol)>|<br\s*/?>", "\n", text)
    lines = [plain(line) for line in text.split("\n")]
    return [line for line in lines if line.strip("'\"• ") not in ("", title)]


# Larger pictures already found, by the list picture they belong to, so each is only looked for once.
LARGER = {}


def larger(full, w, h, small):
    """A picture about 1,000 pixels across for the event's own screen. Originals run to several megabytes, so
    the original is used only when it is small. Their site makes a 1024 version of anything larger."""
    if small in LARGER:
        return LARGER[small]
    if max(w, h) <= 1024:
        return full
    scale = 1024 / max(w, h)
    stem, dot, kind = full.rpartition(".")
    guess = f"{stem.removesuffix('-scaled')}-{round(w * scale)}x{round(h * scale)}{dot}{kind}"
    try:
        req = urllib.request.Request(guess, method="HEAD", headers={"User-Agent": AGENT})
        with urllib.request.urlopen(req, timeout=15) as r:
            return guess if r.status == 200 else small
    except Exception:
        return small


def read_events(page):
    """The events page describes each event for search engines, with its dates. The text sits beside it."""
    out = []
    for block in re.split(r'(?=<div id="event_\d+_\d+")', page)[1:]:
        ident = re.match(r'<div id="event_(\d+_\d+)"', block).group(1)
        find = lambda k: (re.search(rf'"{k}":\s*"([^"]*)"', block) or [None, ""])[1]
        stamp = lambda v: datetime.datetime(*map(int, re.match(r"(\d+)-(\d+)-(\d+)T(\d+):(\d+)", v).groups()))
        try:
            start, end = stamp(find("startDate")), stamp(find("endDate"))
        except AttributeError:
            continue
        title = plain(find("name"))
        body = re.search(r'class="eventon_desc_in"[^>]*>(.*?)</div>', block, re.S)
        paragraphs = [plain(p) for p in re.findall(r"<p[^>]*>(.*?)</p>", body.group(1), re.S)] if body else []
        detail = shorten(next((p for p in paragraphs if p.strip("'\" ") not in ("", title)), ""))
        t = lambda d: d.strftime("%-I:%M %p").replace(":00", "")
        # Some entries end before they start, or have no length. Their day is right, so only the day is used.
        timed = end > start
        # The picture staff gave the event, in the size their page uses for lists (600 pixels on the long side).
        picture = re.search(r"data-thumb='(https://[^']+)'", block) or re.search(r'data-f="(https://[^"]+)"', block)
        full = re.search(r'data-f="(https://[^"]+)" data-h="(\d+)" data-w="(\d+)"', block)
        iso = lambda d: d.strftime("%Y-%m-%dT%H:%M")
        out.append({
            "id": ident, "title": title, "start": start.strftime("%Y-%m-%d"),
            "end": max(start, end).strftime("%Y-%m-%d"),
            "time": f"{t(start)} to {t(end)}" if timed else None,
            "detail": detail, "link": find("url"), "image": picture.group(1) if picture else None,
            # For the event's own screen: the whole description, a larger picture, and the exact times.
            "body": whole(block, title),
            "picture": larger(full.group(1), int(full.group(3)), int(full.group(2)), picture.group(1)) if full and picture else None,
            "from": iso(start) if timed else None, "to": iso(end) if timed else None,
        })
    if not out:
        raise ValueError("no events found")
    return sorted(out, key=lambda e: e["start"])


def read_news(posts):
    out = []
    for p in posts:
        date = datetime.datetime.fromisoformat(p["date"])
        excerpt = re.sub(r"\s*(\[…\]|…|\[\.\.\.\])\s*$", "…", plain(p["excerpt"]["rendered"]))
        out.append({"id": str(p["id"]), "title": plain(p["title"]["rendered"]), "date": date.strftime("%B %-d, %Y"),
                    "excerpt": shorten(excerpt), "link": p["link"]})
    return out


# What every saved event must carry. Add a name here when events gain a part, and the next run reads them again.
EVENT_KEYS = ("image", "body", "picture", "from", "to")

# What to read again only after this many hours.
SLOW = {
    "weather": (0.9, read_weather),
    "schedule": (12, lambda: read_schedule(get(SITE + "/pages?slug=operating-schedule&_fields=content")[0]["content"]["rendered"])),
    "events": (24, lambda: read_events(get_page("https://www.mtashland.com/event-directory/"))),
    "news": (6, lambda: read_news(get(SITE + "/posts?per_page=30&_fields=id,date,title,link,excerpt"))),
}


def main():
    saved = sys.argv[sys.argv.index("--page") + 1] if "--page" in sys.argv else None
    out = pathlib.Path(sys.argv[sys.argv.index("--out") + 1]) if "--out" in sys.argv else OUT
    before = json.loads(out.read_text()) if out.exists() else {}
    now = datetime.datetime.now()          # the mountain's time: GitHub sets TZ, and this Mac is already on it
    stamp = now.strftime("%Y-%m-%dT%H:%M")
    failed = []
    page = open(saved).read() if saved else get_page(REPORT)
    report, lifts, runs, missing = read_report(page)

    # A page that no longer reads like the report must not replace the last good reading.
    if not report.get("body") or len(lifts) < 6:
        print("::warning::the mountain report could not be read, keeping the last good one:", missing)
        return

    try:
        alert = read_bar(page)
    except ValueError as e:
        alert = before.get("alert")
        failed.append(f"alert bar: {e}")

    # The rest keeps its last good copy while that is recent, or when reading it again fails.
    slow, read_at = {name: before.get(name) for name in SLOW}, dict(before.get("readAt") or {})
    LARGER.update({e["image"]: e["picture"] for e in slow["events"] or [] if e.get("image") and e.get("picture")})

    def due(name):
        age = now - datetime.datetime.fromisoformat(read_at.get(name, "2000-01-01T00:00"))
        # Events saved by an older reader have no picture: read them again now, not a day later.
        stale = name == "events" and any(key not in e for e in slow[name] or [] for key in EVENT_KEYS)
        return not saved and ("--all" in sys.argv or not slow[name] or stale or age >= datetime.timedelta(hours=SLOW[name][0]))

    with ThreadPoolExecutor() as pool:
        jobs = {name: pool.submit(read) for name, (_, read) in SLOW.items() if due(name)}
    for name, job in jobs.items():
        try:
            slow[name] = job.result()
            read_at[name] = stamp
        except Exception as e:
            failed.append(f"{name}: {e}")

    doc = {
        "fetchedAt": stamp, "readAt": read_at,
        "date": now.strftime("%A, %B %-d"),
        "report": report, "lifts": lifts, "runs": runs, "alert": alert, **slow,
        "missing": missing + failed,
    }
    out.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")))
    print(f"wrote {out.name}: {len(lifts)} lifts, {len(runs)} runs, snow {report['snow']}, depth {report['depth']}")
    print("read:", ", ".join(["report", *jobs]), "| missing:", missing + failed or "nothing")


if __name__ == "__main__":
    try:
        main()
    except OSError as e:           # their site is down or slow: the saved copy stands until the next run
        print("::warning::could not reach the mountain's site:", e)
