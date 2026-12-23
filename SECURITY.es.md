<!-- SPDX-License-Identifier: MIT -->
<!-- Copyright (C) 2026 Jesus Palencia <sinfallas@gmail.com> (Creado en Tecno Consultores) -->

# Política de Seguridad — `qa-11x-ui`

## Frontera de Seguridad de Solo Lectura

`qa-11x-ui` está diseñado como una MCP App (`SEP-1865`) **estrictamente de solo lectura**:

1. **Cero mutación del workspace:** El servidor MCP jamás crea, modifica, elimina ni ejecuta archivos dentro de los repositorios observados, jamás invoca Docker ni comandos de shell sobre el repositorio observado y jamás ejecuta `git push`.
2. **Contención estricta de rutas (`SEC-PATH-01`):** Cada ruta de workspace o artefacto se normaliza (`NFKC`), valida contra bytes nulos, secuencias `..` y cadenas de symlinks (`fs.lstatSync` + `fs.realpathSync`), quedando estrictamente contenida en `QA11X_WORKSPACE_ROOTS`.
3. **Lecturas acotadas y defensa contra prototype pollution:** Toda lectura de archivo está acotada (`<= 10 MiB`) y el parseo JSON elimina las claves `__proto__`, `constructor` y `prototype`.
4. **Redacción de secretos y PII (`SEC-06` / `SEC-17`):** Las trazas forenses, hallazgos SARIF, checkpoints y advertencias eliminan caracteres Unicode invisibles/bidi y códigos ANSI, y redactan llaves privadas, credenciales Bearer/Basic, JWTs, tokens de proveedores, credenciales en URLs, correos y SSN antes de renderizarse en la UI.
5. **CSP estricta single-file y frontend libre de XSS:** El bundle single-file Vue 3 (`ui://qa-11x/studio.html`, MIME `text/html;profile=mcp-app`) prohíbe `v-html` e `innerHTML`, no declara orígenes externos (CSP estricta por defecto) y utiliza exclusivamente `@modelcontextprotocol/ext-apps`.
6. **Comprobación de actualizaciones CLI anti-SSRF opt-in y purga segura de `_npx`:** El runtime MCP `stdio` permanece `100%` offline sin tráfico saliente. Solo el subcomando explícito `qa-11x-ui doctor --live` (desactivado con `--offline` o `QA_OFFLINE=1`) ejecuta un único `GET https://registry.npmjs.org/@sinfallas/qa-11x-ui/latest` con fijación TLS por IP pública DNS, tope streaming `<= 64 KiB`, timeout `<= 5000ms` y `<= 1` redirect en lista blanca. `qa-11x-ui upgrade` nunca lanza subprocesos ni escribe en workspaces observados; únicamente purga entradas verificadas de `@sinfallas/qa-11x-ui` en `~/.npm/_npx` con rechazo de symlinks (`SEC-PATH-01`).

## Versiones Soportadas

| Versión | Soportada |
| :--- | :--- |
| `0.1.x` | Sí |

## Reporte de Vulnerabilidades

No abras issues públicos en GitHub para vulnerabilidades de seguridad. Reporta de forma privada a `soporte@tecnoconsultores.net` indicando pasos de reproducción, versión afectada y una prueba de concepto mínima redactada.
