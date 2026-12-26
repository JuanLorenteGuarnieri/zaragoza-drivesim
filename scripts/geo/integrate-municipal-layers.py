#!/usr/bin/env python3
"""Integra árboles y paradas municipales WFS en sectores locales de DriveSim.

Entradas (EPSG:25830): data/sources/zaragoza/*.geojson
Salida: puntos tipo tree/bus_stop en public/city/*.json y procedencia en manifest.json.
Requiere pyproj (requirements-geo.txt). Repetir el proceso es idempotente.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
from typing import Any

from pyproj import Transformer

CITY = Path("public/city")
SOURCE = Path("data/sources/zaragoza")
LOCAL_TO_UTM = None


def first(properties: dict[str, Any], *names: str) -> Any:
    for name in names:
        value = properties.get(name)
        if value not in (None, ""):
            return value
    return None


def number(value: Any) -> float | None:
    try:
        value = float(value)
        return value if math.isfinite(value) and value > 0 else None
    except (TypeError, ValueError):
        return None


def stable_id(feature: dict[str, Any], properties: dict[str, Any], fallback: int) -> str:
    return str(feature.get("id") or first(properties, "id_arbomap", "stop_code", "cod_poste", "cod_poste_", "gid") or fallback)


def local_point(coordinates: list[float], transformer: Transformer, origin: dict[str, float]) -> list[int]:
    lon, lat = transformer.transform(float(coordinates[0]), float(coordinates[1]))
    ky = 111132.0
    kx = 111320.0 * math.cos(math.radians(origin["lat"]))
    x = (lon - origin["lon"]) * kx
    y = (lat - origin["lat"]) * ky
    return [round(x * 10), round(y * 10)]


def cell(point: list[int], size: int = 50) -> tuple[int, int]:
    return math.floor(point[0] / size), math.floor(point[1] / size)


def index_points(sectors: dict[str, dict[str, Any]]) -> dict[str, dict[tuple[int, int], list[dict[str, Any]]]]:
    index: dict[str, dict[tuple[int, int], list[dict[str, Any]]]] = {"tree": {}, "bus_stop": {}}
    for data in sectors.values():
        for point in data.get("points", []):
            if point.get("type") not in index:
                continue
            bucket = index[point["type"]].setdefault(cell(point["p"]), [])
            bucket.append(point)
    return index


def find_duplicate(
    index: dict[tuple[int, int], list[dict[str, Any]]],
    p: list[int],
    threshold_dm: int,
    layer_id: str,
) -> dict[str, Any] | None:
    cx, cy = cell(p)
    best = None
    best_distance = threshold_dm + 1
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for candidate in index.get((cx + dx, cy + dy), []):
                # No fusionar dos ejemplares/paradas distintos del mismo inventario:
                # solo se deduplica entre fuentes (p. ej. OSM frente a Ayuntamiento).
                if candidate.get("sourceDataset") == layer_id:
                    continue
                if layer_id in (candidate.get("municipalSources") or {}):
                    continue
                municipal_data = candidate.get("municipalData") or {}
                if layer_id in (municipal_data.get("sources") or {}):
                    continue
                if municipal_data.get("sourceDataset") == layer_id:
                    continue
                distance = math.hypot(candidate["p"][0] - p[0], candidate["p"][1] - p[1])
                if distance <= threshold_dm and distance < best_distance:
                    best, best_distance = candidate, distance
    return best


def source_payload(item: dict[str, Any]) -> dict[str, Any]:
    """Devuelve solo atributos de un inventario, sin identidad ni geometría."""
    return {
        key: value
        for key, value in item.items()
        if key not in {"id", "p", "type", "municipalSources", "sources"} and value is not None
    }


def source_priority(dataset: str) -> int:
    # El inventario de árboles protegidos aporta medidas de ejemplar más específicas.
    return {"arboles_protegidos": 3, "arbolado_2022": 2}.get(dataset, 1)


def preferred_sources(sources: dict[str, dict[str, Any]]) -> dict[str, Any]:
    if not sources:
        return {}
    selected = max(sources, key=lambda dataset: (source_priority(dataset), dataset))
    return dict(sources[selected])


def current_sources(item: dict[str, Any], collection_key: str) -> dict[str, dict[str, Any]]:
    current = item.get(collection_key)
    if isinstance(current, dict) and current:
        return {str(key): dict(value) for key, value in current.items() if isinstance(value, dict)}
    dataset = item.get("sourceDataset")
    if dataset:
        return {str(dataset): source_payload(item)}
    return {}


def load_layer(source: Path, metadata: dict[str, Any], layer_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
    path = source / f"{layer_id}.geojson"
    info = metadata.get("layers", {}).get(layer_id)
    if not path.exists() or not isinstance(info, dict):
        raise FileNotFoundError(f"Falta la descarga municipal {path} o su metadata")
    raw = path.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != info.get("sha256"):
        raise ValueError(f"{layer_id}: SHA-256 no coincide con metadata.json")
    collection = json.loads(raw)
    if collection.get("type") != "FeatureCollection" or not isinstance(collection.get("features"), list):
        raise ValueError(f"{layer_id}: GeoJSON no es FeatureCollection")
    crs_name = (((collection.get("crs") or {}).get("properties") or {}).get("name") or "")
    if crs_name and "25830" not in crs_name:
        raise ValueError(f"{layer_id}: GeoJSON declara un CRS distinto de EPSG:25830 ({crs_name})")
    if not crs_name and info.get("expectedCrs") != "EPSG:25830":
        raise ValueError(f"{layer_id}: CRS ausente y metadata no declara EPSG:25830")
    if info.get("expectedCrs") != "EPSG:25830":
        raise ValueError(f"{layer_id}: metadata no declara EPSG:25830")
    if len(collection["features"]) != info.get("featureCount"):
        raise ValueError(f"{layer_id}: cantidad de entidades distinta a metadata.json")
    return collection, info


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--city", default=str(CITY))
    parser.add_argument("--source", default=str(SOURCE))
    parser.add_argument("--only", action="append", choices=["arbolado_2022", "arboles_protegidos", "paradas_bus_2025"], help="Integra solo las capas indicadas (se puede repetir).")
    args = parser.parse_args()
    city = Path(args.city)
    source = Path(args.source)
    manifest_path = city / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    metadata = json.loads((source / "metadata.json").read_text(encoding="utf-8"))
    if metadata.get("crs") != "EPSG:25830":
        raise ValueError("La metadata municipal debe declarar EPSG:25830")

    inverse = Transformer.from_crs("EPSG:25830", "EPSG:4326", always_xy=True)
    origin = manifest["origin"]
    sectors: dict[str, dict[str, Any]] = {}
    sector_entries = {entry["key"]: entry for entry in manifest["sectors"]}
    all_layers = ["arbolado_2022", "arboles_protegidos", "paradas_bus_2025"]
    requested_layers = all_layers if not args.only else list(dict.fromkeys(args.only))
    requested_set = set(requested_layers)
    partial_run = requested_set != set(all_layers)

    for entry in manifest["sectors"]:
        path = city / f"{entry['key']}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        # En una ejecución completa se reemplazan todos los puntos municipales.
        # En --only se reemplazan solo los datasets solicitados y se preserva el resto.
        retained = []
        for point in data.get("points", []):
            source_is_municipal = str(point.get("source", "")).startswith("ayuntamiento-zaragoza")
            if source_is_municipal:
                if not partial_run:
                    continue
                sources = current_sources(point, "municipalSources")
                if sources:
                    remaining = {dataset: payload for dataset, payload in sources.items() if dataset not in requested_set}
                    if not remaining:
                        continue
                    point.update(preferred_sources(remaining))
                    point["municipalSources"] = remaining
                elif point.get("sourceDataset") in requested_set:
                    continue
                retained.append(point)
                continue

            municipal_data = point.get("municipalData")
            if isinstance(municipal_data, dict):
                if not partial_run:
                    point.pop("municipalData", None)
                else:
                    sources = current_sources(municipal_data, "sources")
                    if sources:
                        remaining = {dataset: payload for dataset, payload in sources.items() if dataset not in requested_set}
                        if remaining:
                            point["municipalData"] = {**preferred_sources(remaining), "sources": remaining}
                        else:
                            point.pop("municipalData", None)
                    elif municipal_data.get("sourceDataset") in requested_set:
                        point.pop("municipalData", None)
            retained.append(point)
        data["points"] = retained
        sectors[entry["key"]] = data

    def sector_for(p: list[int]) -> str:
        return f"{math.floor(p[0] / 10000)}_{math.floor(p[1] / 10000)}"

    bbox = manifest["bbox"]

    def ensure_sector(key: str) -> None:
        if key in sectors:
            return
        sectors[key] = {"buildings": [], "roads": [], "points": [], "areas": []}
        sector_entries[key] = {"key": key, "bytes": 0, "sha256": ""}

    point_index = index_points(sectors)
    previous_counts = manifest.get("municipalIntegration", {}).get("counts", {})
    counters = {}
    for layer_id in all_layers:
        # Recalcula los contadores de las capas solicitadas; conserva los últimos
        # valores de las demás para que una actualización parcial no los borre.
        old = previous_counts.get(layer_id, {}) if partial_run and layer_id not in requested_set else {}
        counters[layer_id] = {
            key: int(old.get(key, 0) or 0)
            for key in ("downloaded", "integrated", "merged", "outside")
        }
    provenance = {}

    def integrate(layer_id: str, kind: str) -> None:
        collection, info = load_layer(source, metadata, layer_id)
        c = counters[layer_id]
        c["downloaded"] = len(collection["features"])
        for idx, feature in enumerate(collection["features"]):
            geometry = feature.get("geometry") or {}
            coordinates = geometry.get("coordinates")
            if geometry.get("type") != "Point" or not isinstance(coordinates, list) or len(coordinates) < 2:
                raise ValueError(f"{layer_id}: entidad {idx} sin geometría Point válida; no se descarta silenciosamente")
            try:
                east, north = float(coordinates[0]), float(coordinates[1])
            except (TypeError, ValueError) as error:
                raise ValueError(f"{layer_id}: entidad {idx} con coordenadas no numéricas") from error
            if not math.isfinite(east) or not math.isfinite(north):
                raise ValueError(f"{layer_id}: entidad {idx} con coordenadas no finitas")
            props = feature.get("properties") or {}
            lon, lat = inverse.transform(east, north)
            if not (bbox[1] <= lon <= bbox[3] and bbox[0] <= lat <= bbox[2]):
                c["outside"] += 1
                continue
            p = local_point([east, north], inverse, origin)
            key = sector_for(p)
            ensure_sector(key)
            source_id = stable_id(feature, props, idx)
            item: dict[str, Any] = {
                "id": f"municipal:{layer_id}:{source_id}",
                "p": p,
                "type": kind,
                "source": "ayuntamiento-zaragoza",
                "sourceDataset": layer_id,
                "sourceId": source_id,
            }
            if kind == "tree":
                item["species"] = first(props, "especie", "species", "nom_comu", "nombre")
                item["height"] = number(first(props, "altura", "height"))
                item["crownDiameter"] = number(first(props, "diametro_copa", "diameter_crown", "crown_diameter"))
                item["protected"] = layer_id == "arboles_protegidos"
                item["updatedAt"] = first(props, "fecha_actualizacion", "fecha", "updated_at")
            else:
                item["stopName"] = first(props, "stop_name", "short_name", "nombre", "name")
                item["stopCode"] = first(props, "stop_code", "cod_poste", "cod_poste_")
                item["direction"] = first(props, "direction_", "direction")
                item["updatedAt"] = first(props, "fecha", "updated_at")

            payload = source_payload(item)
            existing = find_duplicate(point_index[kind], p, 20 if kind == "tree" else 40, layer_id)
            if existing is not None:
                # Conserva por separado los atributos de cada inventario, aunque varios
                # datasets describan el mismo árbol o parada. El render usa el dataset
                # preferido, pero una actualización parcial puede retirar solo una fuente.
                if str(existing.get("source", "")).startswith("ayuntamiento-zaragoza"):
                    sources = current_sources(existing, "municipalSources")
                    sources[layer_id] = payload
                    existing.update(preferred_sources(sources))
                    existing["municipalSources"] = sources
                else:
                    old_data = existing.get("municipalData", {})
                    old_data = old_data if isinstance(old_data, dict) else {}
                    sources = current_sources(old_data, "sources")
                    sources[layer_id] = payload
                    existing["municipalData"] = {**preferred_sources(sources), "sources": sources}
                c["merged"] += 1
            else:
                item["municipalSources"] = {layer_id: payload}
                sectors[key].setdefault("points", []).append(item)
                point_index[kind].setdefault(cell(p), []).append(item)
                c["integrated"] += 1

        provenance[layer_id] = {
            **info,
            "integratedNew": c["integrated"],
            "mergedWithExisting": c["merged"],
            "outsidePublishedSectors": c["outside"],
        }

    for layer_id in requested_layers:
        integrate(layer_id, "bus_stop" if layer_id == "paradas_bus_2025" else "tree")

    # Escribir sectores de forma compacta y estable.
    for key, data in sectors.items():
        (city / f"{key}.json").write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    manifest["sectors"] = sorted(sector_entries.values(), key=lambda entry: (int(entry["key"].split("_")[0]), int(entry["key"].split("_")[1])))
    manifest["municipalLayers"] = {**manifest.get("municipalLayers", {}), **provenance}
    previous_integration = manifest.get("municipalIntegration", {})
    manifest["municipalIntegration"] = {
        **previous_integration,
        "provider": "Ayuntamiento de Zaragoza / IDEZar GeoServer",
        "crsInput": "EPSG:25830",
        "crsOutput": "coordenadas locales del simulador, dm respecto al origen del manifest",
        "integratedAt": metadata.get("fetchedAt"),
        "updatedLayers": requested_layers,
        "counts": counters,
        "attribution": "Origen de los datos: Ayuntamiento de Zaragoza. No existe patrocinio ni respaldo municipal del proyecto.",
    }
    manifest_path.write_text(json.dumps(manifest, separators=(",", ":"), ensure_ascii=False) + "\n", encoding="utf-8")
    print("Integración municipal:")
    for layer_id, values in counters.items():
        print(f"  {layer_id}: descargadas={values['downloaded']} · nuevas={values['integrated']} · fusionadas={values['merged']} · fuera={values['outside']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
