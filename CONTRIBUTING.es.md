# Contribuir

[English](CONTRIBUTING.md) · **Español**

¡Gracias por ayudar! Las issues y los pull requests en español o en inglés son bienvenidos. Al participar, aceptas seguir el [Código de conducta](CODE_OF_CONDUCT.es.md).

## Preparación

```bash
git clone https://github.com/hvilleg-dev/My-Agent-Undo.git
cd My-Agent-Undo
npm install        # también compila dist/
npm test
npm run lint
```

Las pruebas crean repositorios de git temporales, así que necesitan `git` en tu `PATH`.

## Buenas primeras contribuciones

- **Un agente nuevo.** `npm run new:adapter <id-del-agente> "Nombre visible"` crea `src/agents/<id>.ts`, un ejemplo de payload y una prueba. Completa los TODO con la documentación de hooks del agente, registra el adaptador en `src/agents/index.ts` y, si quieres, enseña a `init` a escribir su configuración en `src/install/index.ts`.
- **Un payload de una versión más nueva de un agente.** Los agentes cambian lo que envían a sus hooks. Añade el nuevo payload en `test/fixtures/<agente>/` (sin borrar el anterior) junto con una prueba.
- Hay más ideas en [docs/good-first-issues.md](docs/good-first-issues.md).

## Reglas del proyecto

- **Nunca bloquear al agente.** Un hook debe terminar con código 0 e imprimir solo lo que deja continuar al agente. Nunca debe aprobar un permiso en nombre de la persona.
- **Nunca tocar el historial de la persona.** Nada de cambios en `HEAD`, las ramas, el índice real, el stash ni los archivos ignorados.
- **Nada sale de la máquina.** Sin llamadas a la red y sin telemetría.
- **Sin dependencias copyleft** (GPL, AGPL, LGPL, SSPL). La CI lo revisa con `npm run check:licenses`. Dependencias de ejecución: pregunta antes; hoy no hay ninguna.
- Añade una línea a `CHANGELOG.md` en "Unreleased".
- Si cambias `README.md` u otro documento que tiene versión en español (`*.es.md`), actualiza los dos, o indica en el pull request que falta la versión en español.
- Los mensajes para las personas, cortos y claros.

## Versiones

[SemVer](https://semver.org/lang/es/). Hasta la 1.0, las versiones menores pueden cambiar la línea de comandos. Mira `CHANGELOG.md` y [docs/RELEASING.es.md](docs/RELEASING.es.md).
