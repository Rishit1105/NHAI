import xml.etree.ElementTree as ET

from fastapi.testclient import TestClient

from app.main import app

c = TestClient(app)


def test_service_metadata_and_paging():
    sets = {x["name"] for x in c.get("/odata/").json()["value"]}
    assert {"dim_dpr", "fact_finding", "fact_boq_item"} <= sets
    m = ET.fromstring(c.get("/odata/$metadata").text)
    ns = {"e": "http://docs.oasis-open.org/odata/ns/edm"}
    assert len(m.findall(".//e:EntityType", ns)) == len(sets) and all(t.find("e:Key", ns) is not None for t in m.findall(".//e:EntityType", ns))
    r = c.get("/odata/fact_finding", params={"$top": 3, "$select": "obs_id,severity"}).json()
    assert len(r["value"]) == 3 and set(r["value"][0]) == {"obs_id", "severity"}
    assert c.get("/odata/sqlite_master").status_code == 404
    assert c.get("/odata/fact_finding", params={"$select": "obs_id; DROP"}).status_code == 400
