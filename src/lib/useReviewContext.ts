'use client'

import { useState, useEffect } from 'react'

export interface ReviewContext {
  fromReview: boolean
  issue?: string
  month?: number
  year?: number
  workerId?: string
  payrollId?: string
  expenseId?: string
  invoiceId?: string
  transactionId?: string
  clientId?: string
}

/**
 * Reads navigation context from the URL query string (set when the user clicks
 * "abrir pantalla avanzada" from Revisión/Cuadratura). Read on mount from
 * window.location.search to avoid forcing the page out of static rendering.
 *
 * Returns null until mounted, then a ReviewContext. `fromReview` is true only
 * when the URL explicitly carries fromReview=true.
 */
export function useReviewContext(): ReviewContext | null {
  const [ctx, setCtx] = useState<ReviewContext | null>(null)

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const num = (k: string) => {
      const v = sp.get(k)
      if (!v) return undefined
      const n = parseInt(v, 10)
      return isNaN(n) ? undefined : n
    }
    setCtx({
      fromReview: sp.get('fromReview') === 'true' || sp.get('fromReview') === '1',
      issue: sp.get('issue') ?? undefined,
      month: num('month'),
      year: num('year'),
      workerId: sp.get('workerId') ?? undefined,
      payrollId: sp.get('payrollId') ?? undefined,
      expenseId: sp.get('expenseId') ?? undefined,
      invoiceId: sp.get('invoiceId') ?? undefined,
      transactionId: sp.get('transactionId') ?? undefined,
      clientId: sp.get('clientId') ?? undefined,
    })
  }, [])

  return ctx
}

export const ISSUE_LABEL: Record<string, string> = {
  missing_payroll:     'Falta nómina / coste empresa',
  payroll_pending:     'Nómina pendiente de validar',
  missing_hours:       'Faltan horas de una trabajadora',
  client_no_hours:     'Cliente sin horas asignadas',
  vat_unknown:         'Gasto con IVA sin clasificar',
  invoice_pending:     'Factura pendiente de validar',
  invoice_error:       'Factura con error de lectura',
  bank_unmatched:      'Movimiento bancario sin conciliar',
}

export const ISSUE_RECOMMENDATION: Record<string, string> = {
  missing_payroll:  'Sube el PDF de la nómina o introduce el coste empresa de esta trabajadora para este mes.',
  payroll_pending:  'Revisa el coste empresa y valida la nómina destacada.',
  missing_hours:    'Sube el archivo de horas, copia las del mes anterior o introduce las horas manualmente.',
  client_no_hours:  'Copia las horas de enero / del mes anterior, o asigna una trabajadora y sus horas a este cliente.',
  vat_unknown:      'Clasifica el tratamiento de IVA del gasto destacado (sin IVA, 21%, 10% o pago fiscal).',
  invoice_pending:  'Revisa los datos de la factura destacada y valídala si son correctos.',
  invoice_error:    'Corrige la fecha/cliente/importe de la factura, o reprocesa el PDF.',
  bank_unmatched:   'Asocia el movimiento a una factura, gasto, nómina o impuesto, o márcalo como transferencia interna.',
}
