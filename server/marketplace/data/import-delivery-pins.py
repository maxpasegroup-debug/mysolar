"""Build the local delivery PIN index from India Post's GeoJSON Lines export.

Extract Datagov_Pincode_Boundaries.geojsonl.7z from the source linked in
client/public/assets/location-data.html, then run this script with the extracted
file path. Python's standard SQLite build with R*Tree support is sufficient.
"""

import json
from pathlib import Path
import re
import sqlite3
import sys
from tempfile import TemporaryDirectory
import zlib


def build(source, output):
    with TemporaryDirectory(dir=output.parent) as directory:
        database = Path(directory) / output.name
        connection = sqlite3.connect(database)
        try:
            connection.executescript("""
                PRAGMA page_size=1024;
                CREATE TABLE areas (id INTEGER PRIMARY KEY, pin TEXT NOT NULL, rings BLOB NOT NULL);
                CREATE VIRTUAL TABLE bounds USING rtree(id, west, east, south, north);
            """)
            for line in source:
                feature = json.loads(line)
                pin = feature["properties"]["Pincode"]
                if not re.fullmatch(r"[1-9][0-9]{5}", pin):
                    raise ValueError(f"Invalid source PIN {pin!r}")
                geometry = feature["geometry"]
                if geometry["type"] == "MultiPolygon":
                    polygons = geometry["coordinates"]
                elif geometry["type"] == "Polygon":
                    polygons = [geometry["coordinates"]]
                else:
                    raise ValueError(f"Unsupported geometry for {pin}")
                for rings in polygons:
                    longitudes, latitudes = zip(*rings[0])
                    data = json.dumps(rings, separators=(",", ":")).encode("ascii")
                    area = connection.execute("INSERT INTO areas(pin, rings) VALUES (?, ?)",
                                              (pin, zlib.compress(data, 9)))
                    connection.execute("INSERT INTO bounds VALUES (?, ?, ?, ?, ?)",
                                       (area.lastrowid, min(longitudes), max(longitudes),
                                        min(latitudes), max(latitudes)))
            connection.commit()
        finally:
            connection.close()
        database.replace(output)


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as source:
        build(source, Path(__file__).with_name("india-delivery-pins.sqlite"))
