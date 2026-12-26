# Relieve (IGN) y alturas (Catastro)
Requiere Python 3.9+. Desde la raíz: `python scripts/geo/enrich.py`. Después, commit de `public/city/`.

## Descarga manual
- **Relieve:** abre en el navegador, guarda como `mdt.asc`:
  https://servicios.idee.es/wcs-inspire/mdt?service=WCS&version=1.0.0&request=GetCoverage&coverage=Elevacion4258_25&crs=EPSG:4258&format=application/asc&interpolationMethod=bilinear&bbox=-1.033523783419472,41.59248338274696,-0.8186782623576123,41.73389522299304&width=720&height=630
  Si da error, consulta los nombres con `...?service=WCS&version=1.0.0&request=GetCapabilities`. El Centro de Descargas del CNIG (MDT05) entrega hojas en UTM/COG, que este script no lee.
- **Alturas:** https://www.catastro.hacienda.gob.es/INSPIRE/buildings/50/ES.SDGC.bu.atom_50.xml → municipio 50900 Zaragoza → zip.
- `python scripts/geo/enrich.py --mdt mdt.asc --catastro A.ES.SDGC.BU.50900.zip`

Atribuir en la interfaz: IGN (CC BY 4.0) y D. G. del Catastro. Regenerar con `build-city.mjs` borra estos datos: ejecutar `enrich.py` después.
