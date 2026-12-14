// Optional source refresh; map generation uses the checked-in snapshot offline.
import { writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import clipping from 'polygon-clipping';
const root = new URL('../', import.meta.url);
const service = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Hydro/MapServer/1/query';
const extents = {
  'Golden Gate': [-122.56, 37.77, -122.40, 37.86],
  'Carquinez Strait': [-122.31, 38.02, -122.10, 38.08],
  'Sacramento–San Joaquin confluence': [-121.90, 37.98, -121.40, 38.18],
};
const features = [], queries = [];
for (const [inlet, bounds] of Object.entries(extents)) {
  const [w, s, e, n] = bounds, rectangle = [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
  for (let offset = 0;; offset += 1000) {
    // Do not simplify adjacent polygon edges independently: that can close an
    // inlet or leave cracks between administrative water tiles.
    const params = new URLSearchParams({ where: '1=1', geometry: bounds.join(','),
      geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
      outFields: 'MTFCC,NAME,AREAWATER', outSR: '4326', returnGeometry: 'true',
      geometryPrecision: '7', orderByFields: 'OBJECTID', resultRecordCount: '1000',
      resultOffset: String(offset), f: 'geojson' });
    const url = `${service}?${params}`, response = await fetch(url);
    assert(response.ok, `Census query failed: ${response.status}`);
    const data = await response.json(); assert(data.features, JSON.stringify(data.error)); queries.push(url);
    for (const feature of data.features) {
      const coordinates = clipping.intersection(feature.geometry.coordinates, rectangle);
      if (coordinates.length) features.push({ type: 'Feature', properties: { ...feature.properties, inlet },
        geometry: { type: 'MultiPolygon', coordinates } });
    }
    console.log(inlet, data.features.length);
    if (!data.exceededTransferLimit && !data.properties?.exceededTransferLimit && data.features.length < 1000) break;
  }
}
const file = 'assets/maps/sources/tiger-sf-bay-inlets.geojson.gz';
const raw = Buffer.from(JSON.stringify({ type: 'FeatureCollection', features }) + '\n');
await writeFile(new URL(file, root), gzipSync(raw, { level: 9 }));
await writeFile(new URL('assets/maps/sources/tiger-sf-bay-inlets.source.json', root), JSON.stringify({
  file, sha256: createHash('sha256').update(raw).digest('hex'),
  attribution: 'U.S. Census Bureau, TIGERweb native-resolution areal hydrography', license: 'Public domain',
  url: service.replace('/query', ''), retrieved: new Date().toISOString().slice(0, 10),
  bounds: extents, queries, coordinateDecimals: 7, simplification: false,
  note: 'All water classes, including unnamed and ocean polygons at the Golden Gate. Native shoreline vertices retained, clipped to the recorded inlet rectangles. Complements the regional outlet snapshot; no inferred straight channel bridges.',
}, null, 2) + '\n');
