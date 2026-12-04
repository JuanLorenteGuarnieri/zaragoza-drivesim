# Despliegue en GitHub Pages

**Estado de verificación:** el workflow y los scripts se han validado sintácticamente y con casos sintéticos; **aún no se ha ejecutado un despliegue real** (hito T0-02). La guía de Vite que sirve de base se consultó el 03/12/2026.

## 1. Pasos manuales en GitHub (una sola vez)
1. Crear el repositorio (público; Pages en cuentas gratuitas exige repo público) y subir el código a `main`.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. **Settings → Environments → `github-pages`:** comprobar que solo `main` puede desplegar.
4. (Recomendado) Proteger `main`: exigir que pase el job `build` antes de fusionar.
5. Generar y subir `package-lock.json` (ver §2): el workflow usa `npm ci`, que falla sin él.

## 2. Primer arranque local
El scaffold deja `package.json` **sin versiones de dependencias** a propósito (no se pudieron consultar versiones reales sin red). Instálalas con lo vigente y confirma el lockfile:
```bash
npm install react react-dom
npm install -D vite @vitejs/plugin-react typescript vitest @types/react @types/react-dom
npm run ci      # typecheck + tests + build + verificación de dist
npm run dev
```
Commitea `package-lock.json`. Revisa en `npm run ci` que `vitest` y `@vitejs/plugin-react` sean compatibles con la versión de Vite instalada; ajusta si npm avisa de pares incompatibles.

## 3. Cómo funciona el workflow (`.github/workflows/deploy.yml`)
- **Disparadores:** `push` a `main`, `pull_request` (solo compila y comprueba) y `workflow_dispatch` (manual).
- **Job `build`:** checkout → Node LTS con caché npm → `npm ci` → `typecheck` → `test` → `build` → **`verify:dist`** → (solo si no es PR) `configure-pages` + `upload-pages-artifact`.
- **Job `deploy`:** solo fuera de PR; usa el entorno `github-pages` y `deploy-pages`.
- Las acciones están fijadas por **SHA** tal como figuran en la guía oficial de Vite (checkout v7, setup-node v7, configure-pages v6, upload-pages-artifact v5, deploy-pages v5). Revisarlas al actualizar.

## 4. Subdirectorio del repositorio (`base`)
`scripts/resolve-base.mjs` es la única fuente de verdad:
| Situación | `base` resultante |
|---|---|
| Local (`npm run dev/build`) | `/` |
| Actions en `usuario/zaragoza-drivesim` | `/zaragoza-drivesim/` |
| Actions en `usuario/usuario.github.io` | `/` |
| Variable de repositorio `VITE_BASE=/` (dominio propio) | `/` |
| `VITE_BASE=/otra/` | `/otra/` |

No se presupone que la app viva en la raíz del dominio. En código se usa siempre `assetUrl('ruta')`; **nunca** `fetch('/ruta')`.

## 5. Dominio propio (opcional, futuro)
1. Settings → Pages → *Custom domain* y registro DNS (CNAME/A según GitHub).
2. Definir la variable de repositorio **`VITE_BASE` = `/`** (Settings → Secrets and variables → Actions → Variables).
3. Relanzar el workflow y ejecutar la lista de §7.
Con Actions como fuente, no hace falta un fichero `CNAME` en el artefacto.

## 6. Verificaciones automáticas del build
`npm run verify:dist` (ejecutado en el CI) comprueba que todas las referencias locales de `dist/index.html` empiezan por la `base` esperada y existen en `dist`, y que los recursos de sondeo están presentes. **Limitación:** no rastrea rutas construidas en tiempo de ejecución (modelos, teselas, workers, `.wasm`); esas las cubre `assetUrl` + el E2E de la Fase 1 (`TEST_PLAN.md`).

## 7. Lista de comprobación tras cada despliegue
- [ ] La página carga bajo la URL real (sin errores 404 en consola).
- [ ] El sondeo muestra `Range` = OK y `WebAssembly` con MIME válido.
- [ ] Recarga en una ruta *hash* concreta funciona.
- [ ] Los datos de la release coinciden con los checksums del manifiesto.
- [ ] Peso total de `dist` dentro del presupuesto (`PERFORMANCE.md`).

## 8. Datos pesados
No van en el repo. El job de build descargará los activos de la release `data-vX.Y.Z` (versión fijada en un fichero del repo), verificará SHA-256 y los copiará a `dist/data/` **antes** de subir el artefacto (ADR-0006, a implementar en T1-07). Presupuesto: sitio ≤ 600 MB.

## 9. Retroceso (rollback)
Revertir el commit en `main` (o relanzar un workflow anterior desde Actions) vuelve a desplegar la versión previa. Los datos están versionados por release, de modo que app y datos pueden retroceder por separado.

## 10. Límites y condiciones (verificados 03/12/2026)
Sitio publicado ≤ 1 GB; despliegue con tiempo máximo de 10 min; ancho de banda con límite blando de 100 GB/mes; **no apto para negocio comercial/SaaS** (el proyecto es no comercial, así que encaja). Con workflow propio no aplica el límite de 10 compilaciones por hora.

## 11. Problemas frecuentes
| Síntoma | Causa probable | Acción |
|---|---|---|
| Página en blanco, 404 en `/assets/…` | `base` incorrecta | Revisar `VITE_BASE` y ejecutar `verify:dist` |
| `npm ci` falla | Falta `package-lock.json` | §2 |
| `.wasm` no carga con `instantiateStreaming` | MIME incorrecto | Usar `WebAssembly.compile(arrayBuffer)` como alternativa (el sondeo lo informa) |
| Fallo de lectura por rangos en Firefox | Posible interacción con compresión (incidencia 2025 de PMTiles) | Spike S-03; evitar compresión implícita en binarios |
| `SharedArrayBuffer` indefinido | Sin aislamiento cross-origin (esperado en Pages) | No depender de él (ADR-0004) |
