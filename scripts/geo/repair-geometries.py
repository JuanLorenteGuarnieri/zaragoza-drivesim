#!/usr/bin/env python3
"""Limpia geometrías urbanas y repara contornos inválidos con GEOS/Shapely.

Uso:
  python scripts/geo/repair-geometries.py              # simulación
  python scripts/geo/repair-geometries.py --apply      # escribe cambios

Los edificios que se dividen en varias piezas tras make_valid se publican como
varias huellas con el mismo id OSM y un atributo geometryPart. Nunca se corrige
una geometría inválida ocultándola: si no puede repararse de forma válida, el
proceso falla antes de escribir los sectores.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from shapely import make_valid
from shapely.geometry import GeometryCollection, MultiPolygon, Polygon

ROOT = Path("public/city")
LAYERS = ("buildings", "roads", "points", "areas")


def same(a: list[float], b: list[float]) -> bool:
    return len(a) >= 2 and len(b) >= 2 and a[0] == b[0] and a[1] == b[1]


def clean_line(points: Any, close: bool = False) -> list[list[float]]:
    """Elimina duplicados consecutivos y normaliza un cierre opcional."""
    if not isinstance(points, list):
        return []
    out: list[list[float]] = []
    for point in points:
        if not isinstance(point, (list, tuple)) or len(point) < 2:
            continue
        x, y = point[0], point[1]
        if not isinstance(x, (int, float)) or not isinstance(y, (int, float)):
            continue
        if not (float("-inf") < float(x) < float("inf") and float("-inf") < float(y) < float("inf")):
            continue
        p = [round(float(x), 3), round(float(y), 3)]
        if not out or not same(out[-1], p):
            out.append(p)
    if close and len(out) > 2:
        while len(out) > 1 and same(out[-1], out[-2]):
            out.pop()
        if not same(out[0], out[-1]):
            out.append(out[0].copy())
        while len(out) > 2 and same(out[-2], out[0]):
            out.pop(-2)
    return out


def polygon_parts(geometry: Any) -> list[Polygon]:
    if isinstance(geometry, Polygon):
        return [geometry]
    if isinstance(geometry, MultiPolygon):
        return list(geometry.geoms)
    if isinstance(geometry, GeometryCollection):
        return [p for child in geometry.geoms for p in polygon_parts(child)]
    return []


def serialize_ring(coords: Any) -> list[list[float]]:
    return clean_line([[x, y] for x, y in coords], close=True)


def fixed_building(building: dict[str, Any], location: str) -> list[dict[str, Any]]:
    outer = clean_line(building.get("pts"), close=True)
    if len(outer) < 4:
        raise ValueError(f"{location}: contorno exterior insuficiente tras limpiar")
    holes = [clean_line(h, close=True) for h in building.get("holes", [])]
    holes = [h for h in holes if len(h) >= 4]
    geom = Polygon(outer, holes)
    repaired = not geom.is_valid
    if repaired:
        geom = make_valid(geom)
    parts = [p for p in polygon_parts(geom) if p.is_valid and p.area > 1.0]
    if not parts:
        raise ValueError(f"{location}: make_valid no produjo polígonos válidos ({geom.geom_type})")
    results = []
    for index, part in enumerate(parts):
        feature = dict(building)
        feature["pts"] = serialize_ring(part.exterior.coords)
        valid_holes = [serialize_ring(ring.coords) for ring in part.interiors]
        valid_holes = [ring for ring in valid_holes if len(ring) >= 4]
        if valid_holes:
            feature["holes"] = valid_holes
        else:
            feature.pop("holes", None)
        if repaired or len(parts) > 1:
            feature["geometryRepair"] = "shapely.make_valid"
        if len(parts) > 1:
            feature["geometryPart"] = index + 1
        results.append(feature)
    return results


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default=str(ROOT))
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    root = Path(args.root)
    manifest_path = root / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    changes = {"buildings": 0, "roads": 0, "removedDegenerateRoads": 0, "areas": 0, "splitBuildings": 0}
    errors: list[str] = []
    staged: dict[Path, dict[str, Any]] = {}

    for entry in manifest.get("sectors", []):
        path = root / f"{entry['key']}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        updated = dict(data)
        buildings = []
        for index, building in enumerate(data.get("buildings", [])):
            pts = clean_line(building.get("pts"), close=False)
            if len(pts) >= 4 and same(pts[0], pts[-1]):
                try:
                    before = building.get("pts", [])
                    fixed = fixed_building(building, f"{entry['key']}.building[{index}] id={building.get('id')}")
                    buildings.extend(fixed)
                    if len(fixed) != 1 or fixed[0].get("pts") != before or fixed[0].get("holes") != building.get("holes"):
                        changes["buildings"] += 1
                    if len(fixed) > 1:
                        changes["splitBuildings"] += len(fixed) - 1
                except Exception as error:
                    errors.append(str(error))
                    buildings.append(building)
            else:
                # Los fragmentos abiertos se dejan para repair-building-rings.mjs.
                building["pts"] = pts
                buildings.append(building)
        updated["buildings"] = buildings

        roads = []
        for road in data.get("roads", []):
            cleaned = clean_line(road.get("pts"), close=False)
            if cleaned != road.get("pts"):
                changes["roads"] += 1
            if len(cleaned) < 2:
                changes["removedDegenerateRoads"] += 1
                continue  # una geometría de un solo punto no representa un tramo vial
            road["pts"] = cleaned
            roads.append(road)
        updated["roads"] = roads

        areas = []
        for area in data.get("areas", []):
            cleaned = clean_line(area.get("pts"), close=bool(area.get("closed")))
            if cleaned != area.get("pts"):
                changes["areas"] += 1
            area["pts"] = cleaned
            areas.append(area)
        updated["areas"] = areas
        staged[path] = updated

    if errors:
        print(f"ERROR: {len(errors)} geometrías no se han podido reparar:")
        for error in errors[:30]:
            print(f" - {error}")
        return 2

    print(("Aplicación" if args.apply else "Simulación") + f" de reparación: {changes}")
    if args.apply:
        for path, data in staged.items():
            path.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
        print(f"Sectores modificados: {len(staged)}")
    else:
        print("No se ha escrito ningún archivo. Repite con --apply para aplicar los cambios.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
