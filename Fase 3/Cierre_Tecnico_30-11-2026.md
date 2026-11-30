# Cierre tecnico Enci-Intel - Grupo 9

Fecha: 30-11-2026

## Version del sistema

- Next.js 15.5.29.
- Node.js 24.22.3.
- Firebase Authentication y Firestore.
- Interfaz actualizada y contexto multitenant.
- PR #16 y PR #17 integrados en main.

## Pruebas tecnicas

- Pruebas unitarias: 20/20 aprobadas.
- Firestore Security Rules: 23/23 aprobadas.
- npm audit: 0 vulnerabilidades detectadas.
- Build, ESLint y TypeScript aprobados.
- Vercel Production Ready para PR #16.

## Docker PF-07

- GitHub Actions Run: 46433734585.
- Construccion y ejecucion aprobadas.
- Validacion HTTP: 5/5 rutas.
- Arranque Next.js: 374 ms.
- Imagen reportada: 192 MB.
- Duracion del job: 1 minuto y 30 segundos.

Evidencia:
https://github.com/slayerba/Capstone-Inteligencia-de-mercado-Grupo-9/actions/runs/46433734585

Limitacion: Firebase ficticio durante la prueba Docker.
No se valido autenticacion real dentro del contenedor
ni la transicion del healthcheck a healthy.

## Datos de demostracion

Empresa A:
- 5 competidores.
- 19 productos.
- 19 productos con precio.
- 11 precios registrados como publicados.
- 8 precios simulados, identificados explicitamente.

Empresa B:
- 4 competidores.
- 8 productos.
- 8 productos con precio.

Total:
- 2 empresas.
- 9 registros de competidores.
- 27 productos.
- 100% de cobertura de precios.

Los precios simulados no constituyen cotizaciones reales.
Los datos no representan una validacion formal de Encipharm.

## Incidencia corregida

Se detectaron 12 registros de Empresa B sin campo id:
4 competidores y 8 productos.

Se completo el identificador interno mediante
una transaccion controlada con respaldo previo.

Se comprobo el funcionamiento de la edicion
de competidores desde Admin B.

No se modificaron las reglas de seguridad.

## Archivos de demostracion

- Excel valido: 16 productos adicionales para Empresa B.
- Excel invalido: se conserva el archivo original.

La importacion masiva se reserva para el video.

Resultado esperado, aun no ejecutado:
- Empresa A: 19 productos.
- Empresa B: 24 productos.
- Total: 43 productos.

## Validaciones pendientes

- Importacion XLSX definitiva y persistencia.
- Comprobacion final de los perfiles restantes.
- Rendimiento y Lighthouse de la nueva version.
- Revision de alerta de seguridad GitHub.
- Comprobacion responsive e internacionalizacion.
- Evidencias audiovisuales y documentacion final.

## Mantenimiento

Se registraron advertencias de dependencias obsoletas
y de actions/checkout@v4, sin impedir las pruebas.

Los respaldos locales de Firebase no se publican
en el repositorio.