# PRD — Zaragoza DriveSim

**Versión:** 0.1 (borrador para revisión) · **Fecha:** 03/12/2026

## 1. Visión
Un simulador de conducción urbana en el navegador, basado en calles reales de Zaragoza, que permita practicar la conducción de un coche **manual** y las situaciones del examen práctico del permiso B **antes** (o además) de las clases prácticas en autoescuela. Aplicación estática, sin cuenta ni servidor, desplegada en GitHub Pages.

## 2. Problema y público
| Público | Necesidad |
|---|---|
| Alumno de autoescuela | Familiarizarse con embrague, marchas, prioridades e intersecciones sin coste por hora ni riesgo. |
| Candidato que repite examen | Practicar errores concretos (STOP, glorietas, estacionamiento, arranque en pendiente). |
| Conductor interesado en Zaragoza | Recorrer la ciudad virtualmente (modo libre). |
| Autoescuelas (uso complementario) | Herramienta de apoyo; **no** se plantea como sustituto de clases. |

## 3. Alcance
### 3.1 Primer hito conducible (M1)
Un **área real de Zaragoza (~1 km²)** cargada desde recursos estáticos; un coche manual funcional en 3D con cámara interior; controles de teclado/ratón; sin tráfico ni evaluación. Criterios en `ROADMAP.md`.

### 3.2 Producto objetivo (v1)
Modo libre, modo prácticas, modo examen con examinador virtual y evaluación por criterios DGT, historial local, tráfico y peatones autónomos. Ver `SRS.md`.

### 3.3 Fuera de alcance (por ahora)
Backend, cuentas, sincronización entre dispositivos, multijugador, móvil/táctil, otros vehículos (moto, camión), toda Zaragoza en la primera versión, certificación oficial.

## 4. Principios de producto
1. **Utilidad educativa antes que espectáculo visual.**
2. **Honestidad:** informar de qué es real (datos municipales) y qué es aproximado (fases semafóricas sintéticas, p. ej.).
3. **Evaluación = estimación formativa**, nunca certificación.
4. **Privacidad:** todo local; sin telemetría por defecto.
5. **Funciona offline tras la primera carga** (objetivo de Fase 7, depende de sectores cacheados).

## 5. Métricas de éxito (propuestas)
| Métrica | Objetivo orientativo |
|---|---|
| Tiempo hasta poder conducir (50 Mbps, caché fría) | ≤ 15 s |
| Fluidez en equipo de referencia | ≥ 60 fps (nivel alto) / ≥ 30 fps (GPU integrada, nivel bajo) |
| Calado reproducible y comprensible | ≥ 80 % de usuarios de prueba lo atribuyen correctamente a su acción |
| Concordancia del evaluador con revisión humana sobre repeticiones | ≥ 85 % de incidencias A (por estado) coincidentes |
| Peso por sesión | ≤ 60 MB típica |

## 6. Riesgos de producto
- **Licencias de datos** (puede obligar a cambiar de fuente o de zona). Ver informe de viabilidad R1–R3.
- **Teclado como periférico** limita el realismo del embrague → asistentes y soporte futuro de mando/volante.
- **GitHub Pages** no admite uso comercial como negocio: el proyecto es **no comercial** (decisión del 04/12/2026) y encaja; si eso cambiara, reevaluar hosting.
- **Expectativas:** no vender el simulador como garantía de aprobado.

## 7. Aspectos legales y de marca
- Sin afiliación ni respaldo de la DGT ni del Ayuntamiento de Zaragoza. Atribución de todas las fuentes (`DATA_SOURCES.md` §5).
- Texto "Simulación formativa, no oficial" visible en informes y en la pantalla de examen.
- No usar logotipos oficiales sin permiso.

## 8. Decisiones pendientes del propietario
1. Elegir la zona piloto entre los candidatos del pipeline.
2. Modelo de coche de referencia para calibrar la física.
3. Dominio propio (sí/no, cuándo).
4. Idioma de la interfaz (español primero; ¿inglés?).
5. ~~Postura sobre monetización~~ — **Resuelto (04/12/2026):** proyecto no comercial.
