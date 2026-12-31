# Seguridad

[English](SECURITY.md) · **Español**

Reporta los problemas de seguridad en privado mediante los [avisos de seguridad de GitHub](https://github.com/hvilleg-dev/My-Agent-Undo/security/advisories/new), no en issues públicas. Incluye qué ejecutaste, qué pasó y, si puedes, una carpeta pequeña o un script que lo muestre.

## Versiones con soporte

Las correcciones van en la versión más reciente. Hasta la 1.0, actualiza a la última versión antes de reportar.

## Qué hace My-Agent-Undo con tus archivos

- Las fotos se guardan solo en tu disco, dentro de la carpeta de git de tu proyecto (o en `.my-agent-undo/` en carpetas que no son repositorios).
- No hace llamadas a la red y no tiene telemetría.
- Los archivos que ignora `.gitignore` (por ejemplo `.env`) nunca se leen para las fotos.
- Las etiquetas de las instrucciones (los primeros 60 caracteres de cada prompt) se guardan con las fotos; desactívalas con `"recordPrompts": false`.
- Los hooks nunca responden preguntas de permisos por ti: solo toman fotos y dejan continuar al agente.

Si haces `git push --mirror` o copias la carpeta `.git`, la referencia de las fotos va con ella. Ejecuta antes `my-agent-undo clear --yes` si eso te importa.
