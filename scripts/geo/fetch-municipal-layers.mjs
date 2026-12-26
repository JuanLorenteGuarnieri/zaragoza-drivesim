// Descarga capas municipales de Zaragoza mediante WFS 2.0 y conserva GeoJSON/metadata.
// Uso: node scripts/geo/fetch-municipal-layers.mjs [--out data/sources/zaragoza]
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';

const args = process.argv.slice(2);
const getArg = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
const output = resolve(getArg('--out', 'data/sources/zaragoza'));
const PAGE_SIZE = Number.parseInt(getArg('--page-size', '4000'), 10);
const MAX_FEATURES = Number.parseInt(getArg('--max-features', '100000'), 10);
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

const layers = [
  {
    id: 'arbolado_2022',
    title: 'Arbolado en vía pública de Zaragoza',
    endpoint: 'https://idezar-sig.zaragoza.es/servicios/geoserver/idezar_base/wfs',
    typeName: 'idezar_base:arboles_2022',
    catalogueUrl: 'https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6580',
    updatedAt: '2022-12-31',
    updateFrequency: 'No planificada',
    attributes: 'Posiciones de arbolado viario; la ficha municipal indica que los campos fitosanitarios detallados son restringidos.',
  },
  {
    id: 'arboles_protegidos',
    title: 'Árboles protegidos de Zaragoza',
    endpoint: 'https://idezar-sig.zaragoza.es/servicios/geoserver/infraestructuraverde/wfs',
    typeName: 'infraestructuraverde:arbol_protegido',
    catalogueUrl: 'https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/6786',
    updatedAt: '2026-10-01',
    updateFrequency: 'Mensual',
    attributes: 'Incluye especie, familia, elemento, distrito, vial, altura, diámetro de copa y fecha de actualización por ejemplar.',
  },
  {
    id: 'paradas_bus_2025',
    title: 'Paradas Bus',
    endpoint: 'https://idezar-sig.zaragoza.es/servicios/geoserver/movilidad/wfs',
    typeName: 'movilidad:MU3_paradas_BUS',
    catalogueUrl: 'https://www.zaragoza.es/web/espacio-de-datos/servicio/catalogo/4008',
    updatedAt: '2025-07-15',
    updateFrequency: 'Irregular',
    attributes: 'Paradas con geometría puntual, código, nombre y sentido; no incluye por sí sola horarios ni servicio en tiempo real.',
  },
];

async function requestPage(layer, startIndex) {
  const url = new URL(layer.endpoint);
  const params = {
    service: 'WFS', version: '2.0.0', request: 'GetFeature',
    typeName: layer.typeName, outputFormat: 'application/json',
    srsName: 'EPSG:25830', count: String(PAGE_SIZE), startIndex: String(startIndex),
  };
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  let lastError;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          'Accept': 'application/geo+json, application/json',
          'User-Agent': 'ZaragozaDriveSim/0.7 (open data integration; contact: project repository)',
        },
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      const text = await response.text();
      let json;
      try { json = JSON.parse(text); }
      catch { throw new Error(`El servidor no devolvió JSON: ${text.slice(0, 300)}`); }
      if (!Array.isArray(json.features)) throw new Error(`WFS sin FeatureCollection: ${JSON.stringify(json).slice(0, 500)}`);
      return json;
    } catch (error) {
      lastError = error;
      console.warn(`${layer.id} página ${startIndex}, intento ${attempt}/5: ${error.message}`);
      if (attempt < 5) await sleep(1500 * attempt * attempt);
    }
  }
  throw new Error(`${layer.id}: descarga fallida desde ${layer.endpoint}: ${lastError?.message ?? 'error desconocido'}`);
}

async function fetchLayer(layer) {
  const features = [], seenIds = new Set();
  let startIndex = 0, matched = null;
  while (true) {
    const page = await requestPage(layer, startIndex);
    if (matched === null) {
      const candidate = Number(page.numberMatched ?? page.totalFeatures);
      if (Number.isFinite(candidate) && candidate >= 0) matched = candidate;
    }
    if (page.features.length === 0) break;
    let added = 0;
    for (const feature of page.features) {
      const props = feature.properties ?? {};
      const stableId = String(feature.id ?? props.id_arbomap ?? props.stop_code ?? props.gid ?? `${startIndex}:${added}`);
      if (seenIds.has(stableId)) continue;
      seenIds.add(stableId);
      features.push(feature);
      added++;
    }
    if (features.length > MAX_FEATURES) throw new Error(`${layer.id}: supera el límite de seguridad ${MAX_FEATURES}`);
    if (added === 0) throw new Error(`${layer.id}: la paginación repite entidades en startIndex=${startIndex}`);
    startIndex += page.features.length;
    console.log(`${layer.id}: ${features.length}${matched === null ? '' : `/${matched}`} entidades`);
    if (matched !== null && features.length >= matched) break;
    if (page.features.length < PAGE_SIZE) break;
    await sleep(350);
  }
  if (matched !== null && features.length !== matched) {
    throw new Error(`${layer.id}: descarga incompleta (${features.length}/${matched})`);
  }
  if (!features.length) throw new Error(`${layer.id}: la capa se ha descargado vacía`);
  const collection = {
    type: 'FeatureCollection',
    name: layer.typeName,
    crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::25830' } },
    features,
  };
  const bytes = Buffer.from(`${JSON.stringify(collection)}\n`);
  return {
    collection,
    metadata: {
      id: layer.id,
      title: layer.title,
      catalogueUrl: layer.catalogueUrl,
      endpoint: layer.endpoint,
      typeName: layer.typeName,
      catalogueLastUpdated: layer.updatedAt,
      updateFrequency: layer.updateFrequency,
      expectedCrs: 'EPSG:25830',
      fetchedAt: new Date().toISOString(),
      featureCount: features.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.byteLength,
      attributes: layer.attributes,
      licence: 'Condiciones de reutilización del Ayuntamiento de Zaragoza (consultar la ficha y el aviso legal).',
      attribution: `Origen de los datos: Ayuntamiento de Zaragoza. Dataset: ${layer.title}. Última actualización indicada en la ficha: ${layer.updatedAt}. El Ayuntamiento no patrocina ni respalda este proyecto.`,
    },
    bytes,
  };
}

mkdirSync(output, { recursive: true });
const metadata = {
  schemaVersion: '1.0.0',
  fetchedAt: new Date().toISOString(),
  crs: 'EPSG:25830',
  provider: 'Ayuntamiento de Zaragoza / IDEZar GeoServer',
  layers: {},
};
const completed = [];
// Descarga todas las capas antes de escribir para no dejar GeoJSON y metadata desincronizados
// si una capa falla o el WFS se interrumpe a mitad del proceso.
for (const layer of layers) {
  const result = await fetchLayer(layer);
  completed.push({ layer, ...result });
  metadata.layers[layer.id] = result.metadata;
}
for (const result of completed) {
  writeFileSync(join(output, `${result.layer.id}.geojson`), result.bytes);
}
writeFileSync(join(output, 'metadata.json'), `${JSON.stringify(metadata, null, 2)}\n`);
console.log(`Capas municipales descargadas en ${output}`);
for (const [id, info] of Object.entries(metadata.layers)) console.log(`  ${id}: ${info.featureCount} entidades · ${info.sha256}`);
