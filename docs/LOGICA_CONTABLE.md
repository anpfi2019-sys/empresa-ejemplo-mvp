# Lógica contable de la demo

## Flujo de datos

1. Una factura pertenece a un cliente y a un mes de servicio.
2. El dashboard usa la base imponible para margen y rentabilidad.
3. El banco espera cobrar el total de la factura, IVA incluido.
4. Cada cliente tiene una pauta de horas y una trabajadora habitual.
5. Las nóminas determinan el coste de empresa; el gasto mensual de personal debe coincidir con esa suma.
6. Los gastos operativos separan neto, IVA y total pagado.
7. Los movimientos bancarios se enlazan con su factura, gasto o nómina.

## IVA

`IVA a liquidar = IVA repercutido - IVA soportado deducible`.

Los conceptos sin IVA, como seguros o comisiones bancarias, tienen IVA cero. Los Modelos 303 y 111 usan `vatTreatment=tax_payment`, `vatDeductible=false` y `vatAmount=0`.

## Banco

Los importes de cobros y pagos se guardan positivos; `direction` indica si aumentan o reducen el saldo. `balanceAfter` se conserva únicamente como saldo posterior al movimiento.

Los traspasos internos tienen `direction=transfer` y `category=transfer`. Se muestran para trazabilidad, pero no entran en ventas, gastos ni resultado.

## Horas

`ClientDefaultAssignment` describe la pauta habitual. `WorkAssignment` materializa esa pauta cada mes y `HoursLog` resume el total mensual por trabajadora. La demo verifica que el total de asignaciones coincida con el total mensual y que cada cliente facturado tenga cobertura.

## Datos sintéticos

La empresa empieza su actividad en enero de 2026. Los pagos trimestrales de abril, julio y octubre se calculan sobre el trimestre anterior. El cuarto trimestre quedaría liquidado en enero de 2027 y por eso no aparece como pago dentro de 2026.
