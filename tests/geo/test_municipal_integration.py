"""Pruebas de regresión para integración municipal completa/parcial e idempotente."""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from pyproj import Transformer

PROJECT_ROOT = Path(__file__).resolve().parents[2]
INTEGRATOR = PROJECT_ROOT / "scripts" / "geo" / "integrate-municipal-layers.py"


class MunicipalIntegrationTests(unittest.TestCase):
    def test_full_integration_accounts_all_layers_and_is_idempotent(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            city = root / "public" / "city"
            source = root / "data" / "sources" / "zaragoza"
            city.mkdir(parents=True)
            source.mkdir(parents=True)

            origin = {"lat": 41.663189302869996, "lon": -0.926101022688542}
            to_utm = Transformer.from_crs("EPSG:4326", "EPSG:25830", always_xy=True)
            east, north = to_utm.transform(origin["lon"], origin["lat"])
            layers = {
                "arbolado_2022": [
                    {
                        "type": "Feature", "id": "trees.1",
                        "geometry": {"type": "Point", "coordinates": [east, north]},
                        "properties": {"id": 1, "species": "olmo"},
                    }
                ],
                "arboles_protegidos": [
                    {
                        "type": "Feature", "id": "protected.1",
                        "geometry": {"type": "Point", "coordinates": [east, north]},
                        "properties": {"id_arbomap": 1, "especie": "platanus", "altura": 12},
                    },
                    {
                        "type": "Feature", "id": "protected.2",
                        "geometry": {"type": "Point", "coordinates": [east + 1.5, north]},
                        "properties": {"id_arbomap": 2, "especie": "tilia", "altura": 8},
                    },
                ],
                "paradas_bus_2025": [
                    {
                        "type": "Feature", "id": "bus.1",
                        "geometry": {"type": "Point", "coordinates": [east + 60, north]},
                        "properties": {"stop_name": "Parada de prueba", "stop_code": "B1"},
                    }
                ],
            }
            metadata_layers = {}
            for layer_id, features in layers.items():
                collection = {
                    "type": "FeatureCollection",
                    "crs": {
                        "type": "name",
                        "properties": {"name": "urn:ogc:def:crs:EPSG::25830"},
                    },
                    "features": features,
                }
                raw = (json.dumps(collection, separators=(",", ":")) + "\n").encode()
                (source / f"{layer_id}.geojson").write_bytes(raw)
                metadata_layers[layer_id] = {
                    "id": layer_id,
                    "title": layer_id,
                    "catalogueUrl": "https://www.zaragoza.es/catalogo",
                    "endpoint": "https://idezar-sig.zaragoza.es/wfs",
                    "typeName": f"test:{layer_id}",
                    "catalogueLastUpdated": "2026-10-01",
                    "updateFrequency": "Mensual",
                    "expectedCrs": "EPSG:25830",
                    "fetchedAt": "2026-12-26T00:00:00Z",
                    "featureCount": len(features),
                    "sha256": hashlib.sha256(raw).hexdigest(),
                    "bytes": len(raw),
                    "attribution": "Ayuntamiento de Zaragoza",
                }
            (source / "metadata.json").write_text(
                json.dumps({
                    "crs": "EPSG:25830",
                    "fetchedAt": "2026-12-26T00:00:00Z",
                    "layers": metadata_layers,
                }),
                encoding="utf-8",
            )

            sector = {
                "buildings": [], "roads": [], "areas": [],
                "points": [{"id": "osm-tree", "p": [0, 0], "type": "tree", "species": "olmo"}],
            }
            (city / "0_0.json").write_text(json.dumps(sector, separators=(",", ":")), encoding="utf-8")
            manifest_path = city / "manifest.json"
            manifest_path.write_text(json.dumps({
                "origin": origin,
                "bbox": [41.5924, -1.0335, 41.7338, -0.8186],
                "sectors": [{"key": "0_0", "bytes": 0, "sha256": ""}],
            }), encoding="utf-8")

            command = [sys.executable, str(INTEGRATOR), "--city", str(city), "--source", str(source)]
            subprocess.run(command, cwd=PROJECT_ROOT, check=True, capture_output=True, text=True)
            first_sectors = {
                path.name: path.read_bytes()
                for path in city.glob("*.json")
                if path.name != "manifest.json"
            }
            first_manifest = manifest_path.read_bytes()
            points = [
                point
                for raw_sector in first_sectors.values()
                for point in json.loads(raw_sector).get("points", [])
            ]
            updated = json.loads(first_manifest)
            osm_tree = next(point for point in points if point.get("id") == "osm-tree")
            self.assertEqual(
                set(osm_tree["municipalData"]["sources"]),
                {"arbolado_2022", "arboles_protegidos"},
            )
            self.assertEqual(
                len([point for point in points if "arboles_protegidos" in point.get("municipalSources", {})]),
                1,
            )
            self.assertEqual(
                len([point for point in points if point.get("type") == "bus_stop" and point.get("sourceDataset") == "paradas_bus_2025"]),
                1,
                msg=f"points={points!r}; counts={updated.get('municipalIntegration', {}).get('counts')!r}",
            )

            counts = updated["municipalIntegration"]["counts"]
            for layer_id, features in layers.items():
                result = counts[layer_id]
                self.assertEqual(result["downloaded"], len(features))
                self.assertEqual(result["integrated"] + result["merged"] + result["outside"], len(features))

            subprocess.run(command, cwd=PROJECT_ROOT, check=True, capture_output=True, text=True)
            second_sectors = {
                path.name: path.read_bytes()
                for path in city.glob("*.json")
                if path.name != "manifest.json"
            }
            self.assertEqual(second_sectors, first_sectors)
            self.assertEqual(manifest_path.read_bytes(), first_manifest)

    def test_partial_refresh_preserves_other_layers_and_is_idempotent(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            city = root / "public" / "city"
            source = root / "data" / "sources" / "zaragoza"
            city.mkdir(parents=True)
            source.mkdir(parents=True)

            origin = {"lat": 41.663189302869996, "lon": -0.926101022688542}
            to_utm = Transformer.from_crs("EPSG:4326", "EPSG:25830", always_xy=True)
            east, north = to_utm.transform(origin["lon"], origin["lat"])
            feature = {
                "type": "Feature",
                "id": "protected.1",
                "geometry": {"type": "Point", "coordinates": [east, north]},
                "properties": {
                    "id_arbomap": 1,
                    "especie": "platanus",
                    "altura": 12,
                    "diametro_copa": 6,
                },
            }
            close_sibling = {
                **feature,
                "id": "protected.2",
                "geometry": {"type": "Point", "coordinates": [east + 1.5, north]},
                "properties": {
                    "id_arbomap": 2,
                    "especie": "tilia",
                    "altura": 8,
                    "diametro_copa": 4,
                },
            }
            collection = {
                "type": "FeatureCollection",
                "crs": {
                    "type": "name",
                    "properties": {"name": "urn:ogc:def:crs:EPSG::25830"},
                },
                "features": [feature, close_sibling],
            }
            raw = (json.dumps(collection, separators=(",", ":")) + "\n").encode()
            (source / "arboles_protegidos.geojson").write_bytes(raw)
            source_info = {
                "id": "arboles_protegidos",
                "title": "Árboles protegidos",
                "catalogueUrl": "https://www.zaragoza.es/catalogo",
                "endpoint": "https://idezar-sig.zaragoza.es/wfs",
                "typeName": "test:protected",
                "catalogueLastUpdated": "2026-10-01",
                "updateFrequency": "Mensual",
                "expectedCrs": "EPSG:25830",
                "fetchedAt": "2026-12-26T00:00:00Z",
                "featureCount": 2,
                "sha256": hashlib.sha256(raw).hexdigest(),
                "bytes": len(raw),
                "attribution": "Ayuntamiento de Zaragoza",
            }
            (source / "metadata.json").write_text(
                json.dumps(
                    {
                        "crs": "EPSG:25830",
                        "fetchedAt": "2026-12-26T00:00:00Z",
                        "layers": {"arboles_protegidos": source_info},
                    }
                ),
                encoding="utf-8",
            )

            sector = {
                "buildings": [],
                "roads": [],
                "areas": [],
                "points": [
                    {
                        "id": "old-protected",
                        "p": [0, 0],
                        "type": "tree",
                        "source": "ayuntamiento-zaragoza",
                        "sourceDataset": "arboles_protegidos",
                    },
                    {
                        "id": "keep-bus",
                        "p": [100, 100],
                        "type": "bus_stop",
                        "source": "ayuntamiento-zaragoza",
                        "sourceDataset": "paradas_bus_2025",
                    },
                    {
                        "id": "osm-tree",
                        "p": [0, 0],
                        "type": "tree",
                        "municipalData": {
                            "species": "olmo",
                            "source": "ayuntamiento-zaragoza",
                            "sourceDataset": "arbolado_2022",
                            "sourceId": "tree1",
                        },
                    },
                ],
            }
            (city / "0_0.json").write_text(
                json.dumps(sector, separators=(",", ":")), encoding="utf-8"
            )
            manifest = {
                "origin": origin,
                "bbox": [41.5924, -1.0335, 41.7338, -0.8186],
                "sectors": [{"key": "0_0", "bytes": 0, "sha256": ""}],
                "municipalLayers": {"arbolado_2022": {"featureCount": 9}},
                "municipalIntegration": {
                    "crsInput": "EPSG:25830",
                    "counts": {
                        "arbolado_2022": {
                            "downloaded": 9,
                            "integrated": 7,
                            "merged": 2,
                            "outside": 0,
                        },
                        "paradas_bus_2025": {
                            "downloaded": 5,
                            "integrated": 5,
                            "merged": 0,
                            "outside": 0,
                        },
                    },
                },
            }
            manifest_path = city / "manifest.json"
            manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

            command = [
                sys.executable,
                str(INTEGRATOR),
                "--city",
                str(city),
                "--source",
                str(source),
                "--only",
                "arboles_protegidos",
            ]
            subprocess.run(command, cwd=PROJECT_ROOT, check=True, capture_output=True, text=True)
            first_sector = (city / "0_0.json").read_bytes()
            first_manifest = manifest_path.read_bytes()

            data = json.loads(first_sector)
            points = data["points"]
            self.assertFalse(any(point.get("id") == "old-protected" for point in points))
            self.assertTrue(any(point.get("id") == "keep-bus" for point in points))
            merged_tree = next(point for point in points if point.get("id") == "osm-tree")
            municipal_data = merged_tree["municipalData"]
            self.assertEqual(municipal_data["sourceDataset"], "arboles_protegidos")
            self.assertEqual(set(municipal_data["sources"]), {"arbolado_2022", "arboles_protegidos"})
            protected_points = [
                point
                for point in points
                if "arboles_protegidos" in point.get("municipalSources", {})
            ]
            self.assertEqual(len(protected_points), 1)

            updated = json.loads(first_manifest)
            counts = updated["municipalIntegration"]["counts"]
            self.assertEqual(counts["arbolado_2022"]["downloaded"], 9)
            self.assertEqual(counts["paradas_bus_2025"]["downloaded"], 5)
            self.assertEqual(counts["arboles_protegidos"]["downloaded"], 2)
            self.assertEqual(counts["arboles_protegidos"]["integrated"], 1)
            self.assertEqual(counts["arboles_protegidos"]["merged"], 1)

            # Repetir exactamente la operación no duplica puntos ni infla contadores.
            subprocess.run(command, cwd=PROJECT_ROOT, check=True, capture_output=True, text=True)
            self.assertEqual((city / "0_0.json").read_bytes(), first_sector)
            self.assertEqual(manifest_path.read_bytes(), first_manifest)


if __name__ == "__main__":
    unittest.main()
