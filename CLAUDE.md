# Contexto para Claude y Codex

Este repositorio es una demo pública con datos totalmente ficticios de `Ejemplo MVP Servicios S.L.`. Nunca se deben introducir nombres, rutas, documentos o cifras de una empresa real.

## Stack

Next.js 14, TypeScript, Tailwind, Prisma y SQLite.

## Fuente de la demo

`prisma/seed.ts` genera de forma determinista todo 2026. `npm run db:seed` reemplaza únicamente la base ficticia de este proyecto.

## Reglas contables obligatorias

1. Rentabilidad e ingreso por hora usan facturación sin IVA.
2. Banco contra facturación compara cobros con el total con IVA.
3. El IVA repercutido viene de facturas emitidas.
4. El IVA soportado solo suma gastos con `vatDeductible=true`.
5. Modelos 303 y 111 son pagos fiscales y nunca IVA soportado.
6. Un traspaso interno no es ingreso ni gasto.
7. `balanceAfter` es un saldo, no un movimiento sumable.
8. Una conciliación real requiere `status=matched`, `matchedEntityType` y `matchedEntityId`; los traspasos son la única excepción sin entidad.
9. `HoursLog` contiene el total mensual de una trabajadora. `WorkAssignment` reparte esas horas entre clientes; no deben sumarse ambas tablas.
10. El personal con `includeInHoursRatios=false` tiene coste, pero queda fuera de productividad e ingreso por hora.
11. Los datos de `source=demo_seed` son sintéticos y validados solo para demostrar el producto.

## Comprobaciones

Antes de entregar cambios ejecutar:

```bash
npm run demo:verify
npm run build
```
