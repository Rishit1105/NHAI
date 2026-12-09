import json

from app import screens as S


def setup(tmp_path, monkeypatch, elements):
    (tmp_path / "corr").mkdir()
    (tmp_path / "osm").mkdir()
    pts = [{"ch": float(i * 100), "lat": 28.0, "lon": 77.0 + i * 100 / (111320 * 0.8829)} for i in range(51)]     # 5 km due east
    (tmp_path / "corr" / "t.json").write_text(json.dumps({"points": pts}))
    (tmp_path / "osm" / "t.json").write_text(json.dumps({"fetched": "2026-12-09", "elements": elements}))
    monkeypatch.setattr(S, "CORR", tmp_path / "corr")
    monkeypatch.setattr(S, "OSM", tmp_path / "osm")


def way(i, lon, **tags):
    return {"type": "way", "id": i, "tags": tags, "geometry": [{"lat": 27.99, "lon": lon}, {"lat": 28.01, "lon": lon}]}


def review(**sb):
    return {"extracted": {"schedule_b": sb}, "synthetic": True}


def lon_at(ch):
    return 77.0 + ch / (111320 * 0.8829)


def test_crossings_need_the_right_structure(tmp_path, monkeypatch):
    setup(tmp_path, monkeypatch, [way(1, lon_at(1000), waterway="river", name="R"), way(2, lon_at(2000), waterway="stream"),
                                  way(3, lon_at(3000), railway="rail"), way(4, lon_at(4000), railway="subway")])
    r = review(new_pipe_culverts=[{"ch": 1010.0}, {"ch": 2050.0}], new_minor_bridges=[{"ch": 3600.0}])
    out = S.screen("t", r)
    c = {x["ch"] // 100: x for x in out["crossings"]}
    assert c[10]["kind"] == "waterway" and not c[10]["covered"]          # a river is not covered by a pipe culvert
    assert c[20]["covered"] and c[20]["nearest"]["kind"] == "pipe culvert"
    assert not c[30]["covered"] and c[30]["nearest"]["gap_m"] == 600       # bridge 600 m away is too far
    assert 40 not in c                                                       # the metro runs underground
    assert out["summary"] == {"waterways": 2, "waterways_uncovered": 1, "railways": 1, "railways_uncovered": 1, "heritage": 0, "heritage_100": 0}


def test_heritage_zones(tmp_path, monkeypatch):
    setup(tmp_path, monkeypatch, [{"type": "node", "id": 9, "lat": 28.0005, "lon": lon_at(2500), "tags": {"historic": "monument", "name": "M"}},
                                  {"type": "node", "id": 10, "lat": 28.002, "lon": lon_at(2600), "tags": {"historic": "fort"}},
                                  {"type": "node", "id": 11, "lat": 28.01, "lon": lon_at(2700), "tags": {"historic": "ruins"}}])
    h = S.screen("t", None)["heritage"]
    assert [(x["name"], x["zone"]) for x in h] == [("M", "prohibited"), (None, "regulated")] and abs(h[0]["distance_m"] - 56) <= 2


def test_forest_length_through_a_polygon(tmp_path, monkeypatch):
    sq = [(27.99, lon_at(1000)), (27.99, lon_at(2000)), (28.01, lon_at(2000)), (28.01, lon_at(1000)), (27.99, lon_at(1000))]
    half1, half2 = sq[:3], sq[2:]                                    # a relation whose outer ring comes in two pieces
    rel = {"type": "relation", "id": 5, "tags": {"boundary": "protected_area", "name": "P"},
           "members": [{"type": "way", "role": "outer", "geometry": [{"lat": a, "lon": b} for a, b in half1]},
                       {"type": "way", "role": "outer", "geometry": [{"lat": a, "lon": b} for a, b in half2]}]}
    setup(tmp_path, monkeypatch, [])
    (tmp_path / "osm" / "t_forest.json").write_text(json.dumps({"fetched": "x", "elements": [rel]}))
    f = S.forest("t")
    a = f["areas"][0]
    assert a["kind"] == "protected area" and abs(a["crossed_m"] - 1000) <= 40 and len(a["runs"]) == 1 and abs(a["runs"][0]["from"] - 1000) <= 20
    assert f["summary"]["protected_m"] == a["crossed_m"]


def test_wetland_kinds(tmp_path, monkeypatch):
    sq = [(27.99, lon_at(500)), (27.99, lon_at(800)), (28.01, lon_at(800)), (28.01, lon_at(500)), (27.99, lon_at(500))]
    way = {"type": "way", "id": 9, "tags": {"natural": "water", "water": "pond"}, "geometry": [{"lat": a, "lon": b} for a, b in sq]}
    setup(tmp_path, monkeypatch, [])
    (tmp_path / "osm" / "t_wet.json").write_text(json.dumps({"fetched": "x", "elements": [way]}))
    w = S.wet("t")
    assert w["areas"][0]["kind"] == "water body" and abs(w["summary"]["water_body_m"] - 300) <= 40 and w["summary"]["wetland_m"] == 0
