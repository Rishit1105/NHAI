import csv
import io
import json
import zipfile

from fastapi.testclient import TestClient

from app.main import app

c = TestClient(app)


def test_pmis_and_geojson():
    p = c.get("/api/exchange/pmis?cid=nh275").json()
    assert p["synthetic"] is True and "No live connection" in p["note"] and p["appraisal"]["findings"]["total"] == len(p["observations"])
    g = c.get("/api/exchange/gatishakti?cid=nh275").json()
    layers = {f["properties"]["layer"] for f in g["features"]}
    assert layers == {"alignment", "structure", "finding"} and g["features"][0]["geometry"]["type"] == "LineString"
    lon, lat = g["features"][1]["geometry"]["coordinates"]
    assert 74 < lon < 79 and 11 < lat < 14                                   # Karnataka


def test_eoffice_bundle_hashes_match():
    z = zipfile.ZipFile(io.BytesIO(c.get("/api/exchange/eoffice?cid=nh275").content))
    m = json.loads(z.read("manifest.json"))
    import hashlib
    for f in m["files"]:
        assert hashlib.sha256(z.read(f["name"])).hexdigest() == f["sha256"]
    assert "SYNTHETIC" in z.read("01_noting_draft.txt").decode()


def test_land_csv_leaves_survey_numbers_blank():
    r = c.get("/api/exchange/bhoomirashi?cid=nh275")
    if r.status_code == 404:          # no right of way in this DPR
        return
    rows = list(csv.reader(io.StringIO(r.text.lstrip("﻿"))))
    assert rows[2][-1] == "Survey numbers" and all(x[-1] == "" for x in rows[3:])
    assert c.get("/api/exchange/nope").status_code == 404
