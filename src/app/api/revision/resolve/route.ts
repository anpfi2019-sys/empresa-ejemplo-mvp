import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { applyBankMatch } from '@/lib/bank-reconciliation'

// ─────────────────────────────────────────────────────────────────────────────
// Resolver endpoint — the contract that guarantees "no false resolved".
//
// Every request: (1) performs a REAL mutation on the related entity (or none for
// 'pending'/upload-style actions), then (2) RECOMPUTES whether the original
// problem still exists, and only reports resolved:true if it's actually gone.
//
// Request body:
//   { action, type, context: {reviewItemId?, workerId?, payrollId?, expenseId?,
//     invoiceId?, transactionId?, clientId?, month?, year?}, value?, notes? }
// Response:
//   { resolved: boolean, message: string, stillMissing?: string }
// ─────────────────────────────────────────────────────────────────────────────

type Ctx = {
  reviewItemId?: string
  workerId?: string
  payrollId?: string
  expenseId?: string
  invoiceId?: string
  transactionId?: string
  clientId?: string
  month?: number
  year?: number
}

function ok(message: string, stillMissing?: string) {
  return NextResponse.json({ resolved: !stillMissing, message, stillMissing })
}
function fail(error: string, status = 422) {
  return NextResponse.json({ resolved: false, error }, { status })
}

// ── Recompute helpers: does the problem STILL exist? ─────────────────────────

async function payrollMissing(workerId: string, month: number, year: number): Promise<boolean> {
  const covering = await prisma.payroll.findFirst({
    where: { workerId, month, year, status: { in: ['validated', 'pending', 'not_available'] } },
  })
  return !covering
}

async function payrollStillPending(payrollId: string): Promise<boolean> {
  const p = await prisma.payroll.findUnique({ where: { id: payrollId } })
  return !p || p.status === 'pending'
}

async function expenseVatUnknown(expenseId: string): Promise<boolean> {
  const e = await prisma.expense.findUnique({ where: { id: expenseId } })
  if (!e) return false
  return e.vatTreatment === 'unknown' || e.vatTreatment === null
}

async function hoursMissing(workerId: string, month: number, year: number): Promise<boolean> {
  // Require real hours (> 0). A 0-hour row only counts as "addressed" via the
  // explicit not_applicable action (which routes to 'dismissed'), never as resolved.
  const h = await prisma.hoursLog.findFirst({
    where: { workerId, month, year, status: { not: 'ignored' }, totalHours: { gt: 0 } },
  })
  return !h
}

async function clientHoursMissing(clientId: string, month: number, year: number): Promise<boolean> {
  const a = await prisma.workAssignment.findFirst({
    where: { clientId, month, year, status: { not: 'rejected' }, hours: { gt: 0 } },
  })
  return !a
}

async function invoiceStillPending(invoiceId: string): Promise<boolean> {
  // Mirror the GET regeneration filter (pending | error) so resolving truly clears it.
  const inv = await prisma.invoice.findUnique({ where: { id: invoiceId } })
  return !!inv && ['pending', 'error'].includes(inv.status)
}

async function bankStillUnmatched(transactionId: string): Promise<boolean> {
  const t = await prisma.bankTransaction.findUnique({ where: { id: transactionId } })
  return !!t && !['matched', 'ignored'].includes(t.status)
}

// ── Finalize the ReviewItem (if any) based on the recomputed outcome ─────────

async function finalizeReviewItem(
  reviewItemId: string | undefined,
  outcome: 'resolved' | 'dismissed' | 'pending',
  action: string,
  notes: string | undefined,
) {
  if (!reviewItemId) return
  const exists = await prisma.reviewItem.findUnique({ where: { id: reviewItemId } })
  if (!exists) return
  if (outcome === 'resolved') {
    await prisma.reviewItem.update({
      where: { id: reviewItemId },
      data: { status: 'resolved', resolutionAction: action, resolutionNote: notes ?? null, resolvedAt: new Date() },
    })
  } else if (outcome === 'dismissed') {
    await prisma.reviewItem.update({
      where: { id: reviewItemId },
      data: {
        status: 'dismissed',
        dismissedReason: notes ?? `Acción: ${action}`,
        dismissedAt: new Date(),
        dismissedBy: 'manual',
      },
    })
  }
  // 'pending' → leave untouched
}

export async function POST(req: NextRequest) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return fail('Cuerpo de petición inválido', 400)
  }

  const action: string = body.action
  const type: string = body.type
  const ctx: Ctx = body.context ?? {}
  const notes: string | undefined = body.notes || undefined
  const rawValue = body.value
  const value = rawValue !== undefined && rawValue !== '' ? parseFloat(String(rawValue)) : undefined

  if (!action) return fail('Falta la acción a ejecutar', 400)

  // "Dejar pendiente" never changes state and never resolves.
  if (action === 'pending') {
    await finalizeReviewItem(ctx.reviewItemId, 'pending', action, notes)
    return ok('Dejado pendiente — no se ha modificado ningún dato.', 'Pendiente sin resolver')
  }

  try {
    switch (type) {
      // ─────────────────────────────── FALTA NÓMINA ───────────────────────────
      case 'missing_payroll': {
        const { workerId, month, year } = ctx
        if (!workerId || !month || !year) return fail('Falta contexto: trabajadora / mes / año')

        if (action === 'upload') {
          return ok(
            'Para subir el PDF de la nómina, abre la pantalla de Nóminas.',
            'Sube el PDF en Nóminas para completar el coste empresa.',
          )
        }

        if (action === 'manual_cost') {
          if (value === undefined || isNaN(value)) return fail('Introduce un coste empresa válido')
          await upsertPayrollCost(workerId, month, year, value, `Coste introducido manualmente. ${notes ?? ''}`.trim())
        } else if (action === 'use_usual') {
          const last = await lastValidatedPayroll(workerId, month, year)
          if (!last?.totalCompanyCost) return fail('No se encontró un coste empresa anterior confirmado para esta trabajadora')
          await upsertPayrollCost(workerId, month, year, last.totalCompanyCost, `Coste habitual copiado de ${last.month}/${last.year} (${last.totalCompanyCost}€). ${notes ?? ''}`.trim())
        } else if (action === 'not_available') {
          await upsertPayrollStatus(workerId, month, year, 'not_available', `Nómina marcada como no disponible. ${notes ?? ''}`.trim())
        } else {
          return fail(`Acción no soportada para falta de nómina: ${action}`)
        }

        const missing = await payrollMissing(workerId, month, year)
        const outcome = missing ? 'pending' : (action === 'not_available' ? 'dismissed' : 'resolved')
        await finalizeReviewItem(ctx.reviewItemId, outcome, action, notes)
        return missing
          ? ok('No se ha podido resolver.', 'Sigue faltando el coste empresa. Introduce un coste o sube el listado/nómina válida.')
          : ok(action === 'not_available' ? 'Marcado como no disponible.' : 'Coste empresa registrado y nómina validada.')
      }

      // ──────────────────────────── NÓMINA PENDIENTE ──────────────────────────
      case 'payroll_pending': {
        const payrollId = ctx.payrollId
        if (!payrollId) return fail('Falta el identificador de la nómina')
        const payroll = await prisma.payroll.findUnique({ where: { id: payrollId } })
        if (!payroll) return fail('La nómina ya no existe', 404)

        if (action === 'validate' || action === 'resolved') {
          if (payroll.totalCompanyCost == null) {
            return ok('No se ha podido validar.', 'Falta coste empresa. Introduce coste o sube listado/nómina válida.')
          }
          await prisma.payroll.update({ where: { id: payrollId }, data: { status: 'validated', notes: appendNote(payroll.notes, notes) } })
        } else if (action === 'manual_cost') {
          if (value === undefined || isNaN(value)) return fail('Introduce un coste empresa válido')
          await prisma.payroll.update({ where: { id: payrollId }, data: { totalCompanyCost: value, status: 'validated', notes: appendNote(payroll.notes, `Coste manual. ${notes ?? ''}`) } })
        } else if (action === 'use_usual') {
          const last = await lastValidatedPayroll(payroll.workerId ?? '', payroll.month, payroll.year)
          if (!last?.totalCompanyCost) return fail('No se encontró un coste anterior confirmado')
          await prisma.payroll.update({ where: { id: payrollId }, data: { totalCompanyCost: last.totalCompanyCost, status: 'validated', notes: appendNote(payroll.notes, `Coste habitual de ${last.month}/${last.year}. ${notes ?? ''}`) } })
        } else if (action === 'not_available') {
          await prisma.payroll.update({ where: { id: payrollId }, data: { status: 'not_available', notes: appendNote(payroll.notes, `No disponible. ${notes ?? ''}`) } })
        } else {
          return fail(`Acción no soportada para nómina pendiente: ${action}`)
        }

        const stillPending = await payrollStillPending(payrollId)
        const outcome = stillPending ? 'pending' : (action === 'not_available' ? 'dismissed' : 'resolved')
        await finalizeReviewItem(ctx.reviewItemId, outcome, action, notes)
        return stillPending
          ? ok('No se ha podido resolver.', 'La nómina sigue pendiente.')
          : ok('Nómina actualizada.')
      }

      // ───────────────────────────── IVA UNKNOWN ──────────────────────────────
      case 'vat_unknown': {
        const expenseId = ctx.expenseId
        if (!expenseId) return fail('Falta el identificador del gasto')
        const exp = await prisma.expense.findUnique({ where: { id: expenseId } })
        if (!exp) return fail('El gasto ya no existe', 404)

        if (action === 'no_vat') {
          await prisma.expense.update({ where: { id: expenseId }, data: { vatTreatment: 'no_vat', vatRate: 0, vatAmount: 0, netAmount: exp.amount, vatDeductible: false, vatNotes: notes ?? 'Sin IVA' } })
        } else if (action === 'vat_21' || action === 'vat_10') {
          const rate = action === 'vat_21' ? 21 : 10
          const net = Math.round((exp.amount / (1 + rate / 100)) * 100) / 100
          await prisma.expense.update({ where: { id: expenseId }, data: { vatTreatment: 'includes_vat', vatRate: rate, vatAmount: Math.round((exp.amount - net) * 100) / 100, netAmount: net, vatDeductible: true, vatNotes: notes ?? `IVA ${rate}% incluido` } })
        } else if (action === 'manual_vat') {
          if (value === undefined || isNaN(value)) return fail('Introduce un tipo de IVA válido (%)')
          const rate = value
          const net = Math.round((exp.amount / (1 + rate / 100)) * 100) / 100
          await prisma.expense.update({ where: { id: expenseId }, data: { vatTreatment: 'manual', vatRate: rate, vatAmount: Math.round((exp.amount - net) * 100) / 100, netAmount: net, vatDeductible: true, vatNotes: notes ?? `IVA ${rate}% (manual)` } })
        } else if (action === 'tax_payment') {
          await prisma.expense.update({ where: { id: expenseId }, data: { category: 'taxes', vatTreatment: 'tax_payment', vatRate: 0, vatAmount: 0, netAmount: exp.amount, vatDeductible: false, vatNotes: notes ?? 'Pago fiscal' } })
        } else {
          return fail(`Acción no soportada para IVA: ${action}`)
        }

        const stillUnknown = await expenseVatUnknown(expenseId)
        await finalizeReviewItem(ctx.reviewItemId, stillUnknown ? 'pending' : 'resolved', action, notes)
        return stillUnknown
          ? ok('No se ha podido resolver.', 'El IVA del gasto sigue sin clasificar.')
          : ok('IVA del gasto clasificado.')
      }

      // ───────────────────────────── FALTAN HORAS ─────────────────────────────
      case 'missing_hours': {
        const { workerId, month, year } = ctx
        if (!workerId || !month || !year) return fail('Falta contexto: trabajadora / mes / año')

        if (action === 'upload') {
          return ok('Para subir el archivo de horas, abre la pantalla de Horas.', 'Sube las horas en la pantalla de Horas.')
        }
        if (action === 'manual_hours') {
          if (value === undefined || isNaN(value) || value <= 0) return fail('Introduce un número de horas mayor que 0 (o usa "no aplicable")')
          await upsertHoursLog(workerId, month, year, value, 'manual', `Horas introducidas manualmente. ${notes ?? ''}`.trim())
        } else if (action === 'use_prev_month') {
          const prevM = month === 1 ? 12 : month - 1
          const prevY = month === 1 ? year - 1 : year
          const prev = await prisma.hoursLog.findFirst({ where: { workerId, month: prevM, year: prevY, status: { not: 'ignored' } } })
          if (!prev?.totalHours) return fail('No se encontraron horas del mes anterior')
          await upsertHoursLog(workerId, month, year, prev.totalHours, 'manual', `Horas copiadas de ${prevM}/${prevY} (${prev.totalHours}h). ${notes ?? ''}`.trim())
        } else if (action === 'use_usual') {
          const usual = await prisma.hoursLog.findFirst({ where: { workerId, status: 'validated', totalHours: { gt: 0 } }, orderBy: [{ year: 'asc' }, { month: 'asc' }] })
          if (!usual?.totalHours) return fail('No hay un patrón de horas habitual confirmado para esta trabajadora')
          await upsertHoursLog(workerId, month, year, usual.totalHours, 'manual', `Horas habituales de ${usual.month}/${usual.year} (${usual.totalHours}h). ${notes ?? ''}`.trim())
        } else if (action === 'not_applicable') {
          await upsertHoursLog(workerId, month, year, 0, 'manual', `No aplicable este mes. ${notes ?? ''}`.trim())
        } else {
          return fail(`Acción no soportada para horas: ${action}`)
        }

        const missing = await hoursMissing(workerId, month, year)
        const outcome = missing ? 'pending' : (action === 'not_applicable' ? 'dismissed' : 'resolved')
        await finalizeReviewItem(ctx.reviewItemId, outcome, action, notes)
        return missing
          ? ok('No se ha podido resolver.', 'Siguen faltando horas para esta trabajadora.')
          : ok(action === 'not_applicable' ? 'Marcado como no aplicable (0 h).' : 'Horas registradas.')
      }

      // ────────────────────────── CLIENTE SIN HORAS ───────────────────────────
      case 'client_no_hours': {
        const { clientId, month, year } = ctx
        if (!clientId || !month || !year) return fail('Falta contexto: cliente / mes / año')

        if (action === 'copy_jan' || action === 'copy_prev') {
          const srcM = action === 'copy_jan' ? 1 : (month === 1 ? 12 : month - 1)
          const srcY = action === 'copy_jan' ? year : (month === 1 ? year - 1 : year)
          const src = await prisma.workAssignment.findMany({ where: { clientId, month: srcM, year: srcY, status: { not: 'rejected' }, hours: { gt: 0 } } })
          if (src.length === 0) return fail(`No hay horas en ${srcM}/${srcY} para copiar de este cliente`)
          for (const a of src) {
            await prisma.workAssignment.upsert({
              where: { clientId_workerId_month_year: { clientId, workerId: a.workerId, month, year } },
              update: { hours: a.hours, weeklyHours: a.weeklyHours, source: 'copied_from_pattern', status: 'confirmed', notes: `Copiado de ${srcM}/${srcY}. ${notes ?? ''}`.trim() },
              create: { clientId, workerId: a.workerId, month, year, hours: a.hours, weeklyHours: a.weeklyHours, source: 'copied_from_pattern', status: 'confirmed', notes: `Copiado de ${srcM}/${srcY}. ${notes ?? ''}`.trim() },
            })
          }
        } else if (action === 'manual_hours') {
          if (!ctx.workerId) return ok('Necesitas elegir trabajadora.', 'Asigna una trabajadora en la pantalla de Horas para registrar las horas.')
          if (value === undefined || isNaN(value) || value <= 0) return fail('Introduce un número de horas mayor que 0')
          await prisma.workAssignment.upsert({
            where: { clientId_workerId_month_year: { clientId, workerId: ctx.workerId, month, year } },
            update: { hours: value, source: 'manual', status: 'confirmed', notes: notes ?? undefined },
            create: { clientId, workerId: ctx.workerId, month, year, hours: value, source: 'manual', status: 'confirmed', notes: notes ?? undefined },
          })
        } else if (action === 'assign_worker') {
          return ok('Abre la pantalla de Horas para asignar trabajadora y horas.', 'Asigna trabajadora y horas en la pantalla de Horas.')
        } else {
          return fail(`Acción no soportada para cliente sin horas: ${action}`)
        }

        const missing = await clientHoursMissing(clientId, month, year)
        await finalizeReviewItem(ctx.reviewItemId, missing ? 'pending' : 'resolved', action, notes)
        return missing
          ? ok('No se ha podido resolver.', 'El cliente sigue sin horas asignadas.')
          : ok('Horas del cliente asignadas.')
      }

      // ───────────────────── MOVIMIENTO BANCARIO SIN CONCILIAR ─────────────────
      case 'bank_unmatched': {
        const transactionId = ctx.transactionId
        if (!transactionId) return fail('Falta el identificador del movimiento')
        const t = await prisma.bankTransaction.findUnique({ where: { id: transactionId } })
        if (!t) return fail('El movimiento ya no existe', 404)

        const matchMap: Record<string, 'invoice' | 'expense' | 'payroll'> = {
          match_invoice: 'invoice', match_expense: 'expense', match_payroll: 'payroll', match_tax: 'expense',
        }
        if (matchMap[action]) {
          const match = await applyBankMatch(prisma, t, matchMap[action])
          if (!match) {
            return ok(
              'No se ha podido conciliar automáticamente.',
              'No hay una factura, gasto o nómina con coincidencia clara de importe y nombre. Ábrelo en Banco y enlázalo manualmente.',
            )
          }
        } else if (action === 'match_payroll_manual') {
          // Manual payroll payment classification — does NOT modify any Payroll record.
          // Only classifies the bank movement as a payroll payment (direction=expense).
          // This way it counts as bankExpense but never duplicates coste empresa.
          const workerName: string = body.payrollWorkerName ?? ''
          const payrollMonthVal: number | undefined = body.payrollMonthVal ? parseInt(body.payrollMonthVal) : undefined
          const payrollYearVal: number | undefined = body.payrollYearVal ? parseInt(body.payrollYearVal) : undefined
          const paymentType: string = body.paymentType ?? 'payroll_normal'

          const subcategoryMap: Record<string, string> = {
            payroll_normal: 'payroll_normal',
            payroll_advance: 'payroll_advance',
            payroll_with_advance: 'payroll_with_advance',
            payroll_discount_adjustment: 'payroll_discount_adjustment',
            payroll_complementary: 'payroll_complementary',
          }
          const subcategory = subcategoryMap[paymentType] ?? 'payroll_payment'

          const noteParts = [
            workerName ? `Trabajadora: ${workerName}` : '',
            payrollMonthVal && payrollYearVal ? `Período nómina: ${payrollMonthVal}/${payrollYearVal}` : '',
            notes ?? '',
          ].filter(Boolean)

          await prisma.bankTransaction.update({
            where: { id: transactionId },
            data: {
              direction: 'expense',
              category: 'payroll_payment',
              subcategory,
              status: 'matched',
              matchedEntityType: 'payroll',
              matchedEntityId: null, // no specific Payroll record — manual classification only
              notes: appendNote(t.notes, noteParts.join(' · ')),
            },
          })
        } else if (action === 'internal') {
          await prisma.bankTransaction.update({
            where: { id: transactionId },
            data: {
              status: 'ignored',
              direction: 'transfer',
              category: 'transfer',
              subcategory: 'internal',
              matchedEntityType: null,
              matchedEntityId: null,
              notes: appendNote(t.notes, `Transferencia interna. ${notes ?? ''}`),
            },
          })
        } else if (action === 'ignore') {
          await prisma.bankTransaction.update({ where: { id: transactionId }, data: { status: 'ignored', notes: appendNote(t.notes, `Ignorado. ${notes ?? ''}`) } })
        } else {
          return fail(`Acción no soportada para movimiento bancario: ${action}`)
        }

        const stillUnmatched = await bankStillUnmatched(transactionId)
        const outcome = stillUnmatched ? 'pending' : (action === 'internal' || action === 'ignore' ? 'dismissed' : 'resolved')
        await finalizeReviewItem(ctx.reviewItemId, outcome, action, notes)
        return stillUnmatched
          ? ok('No se ha podido resolver.', 'El movimiento sigue sin conciliar.')
          : ok('Movimiento conciliado.')
      }

      // ─────────────────────── FACTURA PENDIENTE / GENÉRICO ────────────────────
      case 'invoice_pending': {
        const invoiceId = ctx.invoiceId
        if (!invoiceId) return fail('Falta el identificador de la factura')
        const inv = await prisma.invoice.findUnique({ where: { id: invoiceId } })
        if (!inv) return fail('La factura ya no existe', 404)

        if (action === 'validate' || action === 'resolved') {
          if (!inv.month || !inv.year || inv.baseAmount == null) {
            return ok('No se ha podido validar.', 'Faltan datos (mes, año o importe). Complétalos en la pantalla de Facturas.')
          }
          await prisma.invoice.update({ where: { id: invoiceId }, data: { status: 'validated', notes: appendNote(inv.notes, notes) } })
        } else if (action === 'ignore') {
          await prisma.invoice.update({ where: { id: invoiceId }, data: { status: 'ignored', notes: appendNote(inv.notes, `Ignorada. ${notes ?? ''}`) } })
        } else {
          return fail(`Acción no soportada para factura pendiente: ${action}`)
        }

        const stillPending = await invoiceStillPending(invoiceId)
        const outcome = stillPending ? 'pending' : (action === 'ignore' ? 'dismissed' : 'resolved')
        await finalizeReviewItem(ctx.reviewItemId, outcome, action, notes)
        return stillPending
          ? ok('No se ha podido resolver.', 'La factura sigue pendiente.')
          : ok(action === 'ignore' ? 'Factura ignorada.' : 'Factura validada.')
      }

      // ──────────────────────── ELEMENTOS INFORMATIVOS ────────────────────────
      // Only the explicit 'generic' type (informational ReviewItems: new_client,
      // similar_clients, new_worker…) may be acknowledged without a recompute.
      case 'generic': {
        if (!ctx.reviewItemId) return fail('No hay entidad asociada para resolver')
        if (action === 'resolved') {
          await finalizeReviewItem(ctx.reviewItemId, 'resolved', action, notes)
          return ok('Marcado como resuelto.')
        }
        if (action === 'dismissed' || action === 'ignore') {
          if (!notes) return fail('Indica un motivo para ignorar este elemento')
          await finalizeReviewItem(ctx.reviewItemId, 'dismissed', action, notes)
          return ok('Marcado como ignorado.')
        }
        return fail(`Acción no soportada: ${action}`)
      }

      // Any unknown type with a real underlying problem must NOT be force-resolved.
      default:
        return fail(`Tipo no soportado: ${type}`)
    }
  } catch (err) {
    console.error('Resolve error:', err)
    return fail(String(err), 500)
  }
}

// ── Mutation helpers ─────────────────────────────────────────────────────────

function appendNote(existing: string | null, addition?: string): string | undefined {
  const a = (addition ?? '').trim()
  if (!a) return existing ?? undefined
  return existing ? `${existing} · ${a}` : a
}

async function lastValidatedPayroll(workerId: string, month: number, year: number) {
  return prisma.payroll.findFirst({
    where: {
      workerId,
      status: 'validated',
      totalCompanyCost: { not: null },
      NOT: { month, year },
    },
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
  })
}

async function upsertPayrollCost(workerId: string, month: number, year: number, cost: number, note: string) {
  const existing = await prisma.payroll.findFirst({ where: { workerId, month, year } })
  if (existing) {
    await prisma.payroll.update({ where: { id: existing.id }, data: { totalCompanyCost: cost, status: 'validated', notes: appendNote(existing.notes, note) } })
  } else {
    await prisma.payroll.create({ data: { workerId, month, year, totalCompanyCost: cost, status: 'validated', confidence: 0.95, notes: note } })
  }
}

async function upsertPayrollStatus(workerId: string, month: number, year: number, status: string, note: string) {
  const existing = await prisma.payroll.findFirst({ where: { workerId, month, year } })
  if (existing) {
    await prisma.payroll.update({ where: { id: existing.id }, data: { status, notes: appendNote(existing.notes, note) } })
  } else {
    await prisma.payroll.create({ data: { workerId, month, year, status, confidence: 0.5, notes: note } })
  }
}

async function upsertHoursLog(workerId: string, month: number, year: number, hours: number, sourceType: string, note: string) {
  const existing = await prisma.hoursLog.findFirst({ where: { workerId, month, year } })
  if (existing) {
    await prisma.hoursLog.update({ where: { id: existing.id }, data: { totalHours: hours, weeklyHours: hours / 4.2, status: 'validated', sourceType, notes: appendNote(existing.notes, note) } })
  } else {
    await prisma.hoursLog.create({ data: { workerId, month, year, totalHours: hours, weeklyHours: hours / 4.2, status: 'validated', sourceType, confidence: 0.9, notes: note } })
  }
}
