# Validación de Max

`probe_max.mjs` comprueba el conocimiento versionado, los límites de acceso, la
confirmación de tickets, su estado vivo, el aislamiento de propietario y el
bloqueo de conversaciones concurrentes. La inyección controlada de un fallo
después de persistir un ticket comprueba que el reintento no lo duplica.

La prueba de persistencia conecta con la configuración disponible, pero crea
una **base temporal independiente** cuyo nombre empieza por
`smart_rh_max_canary_` y termina con un identificador hexadecimal aleatorio de
32 caracteres. Solo usa datos ficticios. La actividad de la prueba queda en
esa misma base. No envía correos ni modifica empleados, permisos, asistencia,
documentos, modelos o tickets del proyecto.

La limpieza exige que coincidan el nombre de la base temporal y su marcador de
propiedad antes de retirarla. Si no puede completar la limpieza, la prueba falla
e imprime únicamente el nombre temporal que necesita revisión.

```bash
node ops/max/probe_max.mjs "$PWD" 0123456789abcdef0123456789abcdef --offline
```

Sin `--offline` se ejecuta la prueba real de MongoDB. El identificador debe ser
nuevo en cada ejecución. No uses el ejemplo fijo para varias pruebas
concurrentes. `--require-indexes` exige además los índices únicos de sesiones y
tickets y el TTL de sesiones en la base original; esa parte solo lee metadatos.

La integración continua ejecuta `ci.py` usando exclusivamente el servicio
temporal de CI. No admite una URL remota ni copia variables de producción.
Un fallo impide aprobar el control `backend-ci`.
