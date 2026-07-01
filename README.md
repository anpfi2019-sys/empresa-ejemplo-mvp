# Ejemplo MVP Servicios

Demo pública de un dashboard financiero para una empresa ficticia de servicios. Controla facturas, clientes, gastos, banco, nóminas, horas, IVA, flujo de caja, ratios y cuadratura mensual.

> Todos los nombres, importes, documentos y movimientos son ficticios. El proyecto no contiene datos de ninguna empresa o persona real.

## Contenido de la demo

- Año 2026 completo, de enero a diciembre.
- 12 clientes recurrentes y 144 facturas validadas.
- 7 trabajadoras ficticias, una de administración excluida de ratios operativos.
- Horas mensuales y asignaciones por cliente sin duplicados.
- Gastos con IVA deducible, sin IVA y pagos fiscales correctamente separados.
- Modelos 303 y 111 tratados como pagos fiscales, nunca como IVA soportado.
- Banco conciliado contra facturas, gastos y nóminas.
- Traspasos internos visibles, pero excluidos de ingresos y gastos.
- Saldo bancario calculado movimiento a movimiento.

## Arranque local

```bash
npm install
npm run db:push
npm run db:seed
npm run dev
```

Abrir `http://localhost:3000`.

## Verificación

```bash
npm run demo:verify
npm run build
```

El generador de `prisma/seed.ts` es determinista e idempotente: puede reconstruir toda la base ficticia desde cero.

## Documentación

- `docs/LOGICA_CONTABLE.md`: reglas contables y relaciones entre módulos.
- `CLAUDE.md`: contexto operativo para Claude o Codex.
- `PRODUCT.md` y `DESIGN.md`: propósito y sistema visual del producto.

## Despliegue

La demo usa Prisma y SQLite. En Netlify los datos de lectura pueden publicarse junto con la aplicación, pero las escrituras de SQLite no son persistentes en funciones serverless. Para permitir importaciones y cambios duraderos en una versión pública hay que migrar la base a PostgreSQL, Turso u otro servicio persistente.

`netlify.toml` prepara una compilación con la base ficticia regenerada. No debe usarse con una base real.
