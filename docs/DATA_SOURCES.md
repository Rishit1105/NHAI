# Data sources

Every outside source PRAMAAN uses. Recorded 8 December 2026; updated 9 December 2026.

| Source | Used for | Terms | Attribution | Status |
|---|---|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Alignments of nine corridors | ODbL | © OpenStreetMap contributors | Shown on the map |
| [OpenStreetMap](https://www.openstreetmap.org/copyright), via the [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) | Waterways, railways and heritage features within 500 m of each alignment, for the site screens | ODbL | © OpenStreetMap contributors | Fetched once with `backend/scripts/fetch_osm.py`, which sends only alignment points; not in git |
| [OSRM demo server](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy) | Tracing those alignments once, when they were built | Light use with attribution | OSRM | Not called when the app runs |
| [AWS Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) | Ground levels | Open data; each underlying source needs credit | © Mapzen, OpenStreetMap and others; SRTM, 3DEP and GMTED2010 courtesy of USGS | Partly shown: the map credits AWS Terrain Tiles only |
| [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) | Ground pictures | Esri's terms: free to view with credit, **not an open licence** | © Esri and its data providers | Shown. **Terms not yet checked for tile caching; an open fallback is still to be built** |
| MoSPI IPMD Flash Reports | Training the overrun model | Government publication; **reuse terms not yet confirmed** | Ministry of Statistics and Programme Implementation | Reports stay off git; only the trained model is committed |
| IRC and MoRTH standards | Clauses cited by the rules | Copyright of IRC and MoRTH | Code and clause number | Cited in short, not reproduced |
| NHAI sample DPR (NH-753B) | Hackathon appraisal only | May not be shared, published or used otherwise | — | Never in git, never sent off the machine |
| [UK Government GHG Conversion Factors 2026](https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026), full set, sheet Material use | Carbon of aggregates, asphalt and concrete in the BOQ | Open Government Licence v3.0 | Contains public sector information licensed under the Open Government Licence v3.0. Department for Energy Security and Net Zero | Six values copied into `backend/app/carbon.py`; the spreadsheet is not in the repo. UK factors, shown as such |
| [Whisper base, CTranslate2 conversion](https://huggingface.co/Systran/faster-whisper-base) | Spoken questions to text, on this machine | MIT | — | Downloaded once to `backend/data/models/whisper-base` (141 MB, gitignored). No audio leaves the machine |
| OpenStreetMap wetlands, lakes, ponds and reservoirs (Overpass API) | Length of the alignment across wet ground | ODbL 1.0 | © OpenStreetMap contributors | `backend/data/osm/<cid>_wet.json`, gitignored |
| OpenStreetMap forest and protected areas (Overpass API) | Length of the alignment through mapped forest and protected land | ODbL 1.0 | © OpenStreetMap contributors | `backend/data/osm/<cid>_forest.json`, gitignored. A map is not the forest record |
| Synthetic DPRs | Demonstration and testing | Made by PRAMAAN | — | Stamped on every page |
