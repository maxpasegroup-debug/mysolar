"""Build the read-only service-area index with Python's standard library.

Run with the GeoNames IN.zip and India Post pincode.csv listed in
client/public/assets/location-data.html. Uses the existing PIN boundary index.
"""
import csv
from collections import defaultdict
from io import TextIOWrapper
import json
from pathlib import Path
import re
import sqlite3
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import zlib


def crossings(rings, y):
    for ring in rings:
        ax, ay = ring[-1]
        for bx, by in ring:
            if (ay > y) != (by > y):
                yield ax + (bx - ax) * (y - ay) / (by - ay)
            ax, ay = bx, by


def pin_point(rings, south, north):
    # The midpoint of the longest interior interval stays on land even
    # when a concave PIN polygon's bounding-box centre falls outside it.
    for fraction in (0.5, 0.4, 0.6):
        y = south + fraction * (north - south)
        xs = sorted(crossings(rings, y))
        if len(xs) >= 2:
            a, b = max(zip(xs[::2], xs[1::2]), key=lambda pair: pair[1] - pair[0])
            return y, (a + b) / 2
    raise ValueError('Empty postal polygon')


def build(db, cities, offices):
    db.executescript("""
        PRAGMA journal_mode=OFF;
        CREATE TABLE places(lat INTEGER, lon INTEGER, name TEXT COLLATE NOCASE,
                            PRIMARY KEY(lat,lon,name)) WITHOUT ROWID;
        CREATE TABLE pins(pin TEXT PRIMARY KEY, lat INTEGER, lon INTEGER) WITHOUT ROWID;
    """)

    def add(name, lat, lon):
        name = ' '.join(name.replace(',', ' ').split())
        if name and len(name) <= 100 and not re.search(r'[<>]', name):
            db.execute('INSERT OR IGNORE INTO places VALUES (?,?,?)',
                       (round(lat * 100000), round(lon * 100000), name))

    with ZipFile(cities) as archive, archive.open('IN.txt') as data:
        for line in TextIOWrapper(data, encoding='utf-8'):
            row = line.split('\t')
            if row[6] == 'P' and row[7] not in ('PPLH', 'PPLQ', 'PPLW'):
                add(row[2] or row[1], float(row[4]), float(row[5]))

    points = defaultdict(list)
    with open(offices, encoding='utf-8-sig') as data:
        for row in csv.DictReader(data):
            try:
                lat, lon = float(row['Latitude']), float(row['Longitude'])
            except ValueError:
                continue
            name = re.sub(r'\s+[BSH]\.?O\.?(?:\s+\(.*\))?$', '', row['OfficeName'].strip(), flags=re.I)
            points[row['Pincode']].append((name, lat, lon, row['OfficeType'] == 'HO'))

    source = Path(__file__).with_name('india-delivery-pins.sqlite')
    with sqlite3.connect(source.resolve().as_uri() + '?mode=ro', uri=True) as postal:
        centres = {}
        for pin, data, west, east, south, north in postal.execute(
                'SELECT pin,rings,west,east,south,north FROM areas JOIN bounds USING(id)'):
            rings = json.loads(zlib.decompress(data))
            size = (north - south) * (east - west)
            if pin not in centres or size > centres[pin][0]:
                centres[pin] = (size, *pin_point(rings, south, north))
            for name, lat, lon, head in points[pin]:
                if west <= lon <= east and south <= lat <= north and sum(x > lon for x in crossings(rings, lat)) % 2:
                    add(name, lat, lon)
                    if head:
                        centres[pin] = (float('inf'), lat, lon)
        for pin, (_, lat, lon) in centres.items():
            db.execute('INSERT INTO pins VALUES (?,?,?)', (pin, round(lat*100000), round(lon*100000)))
    db.execute('CREATE INDEX by_name ON places(name)')
    db.commit()
    db.execute('VACUUM')
    print(db.execute('SELECT count(*) FROM places').fetchone()[0], 'places,', len(centres), 'PIN codes')


if __name__ == '__main__':
    output = Path(__file__).with_name('india-service-areas.sqlite')
    with TemporaryDirectory(dir=output.parent) as folder:
        temp = Path(folder) / output.name
        db = sqlite3.connect(temp)
        try:
            build(db, *sys.argv[1:])
        finally:
            db.close()
        temp.replace(output)
