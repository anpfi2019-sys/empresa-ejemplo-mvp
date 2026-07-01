import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

function advancedHref(
  base: string,
  issue: string,
  params: Record<string, string | number | undefined>,
): string {
  const sp = new URLSearchParams()
  sp.set('issue', issue)
  sp.set('fromReview', 'true')
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') sp.set(k, String(v))
  }
  return `${base}?${sp.toString()}`
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const monthRaw = searchParams.get('month')
  const month = monthRaw !== null && monthRaw !== '' ? parseInt(monthRaw) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined
  // month === 0 means "all months of the year"
  const isAnnual = month === 0

  // DB-backed ReviewItems (still pending) — no month filter, always shown in full
  const rawItems = await prisma.reviewItem.findMany({
    where: { status: 'pending' },
    orderBy: { createdAt: 'asc' },
  })

  const items = rawItems.map(it => {
    let resolverType: string | null = 'generic'
    let advanced: string | undefined
    const context: any = { reviewItemId: it.id }

    if (it.type === 'payroll_pending' && it.relatedEntityType === 'payroll' && it.relatedEntityId) {
      resolverType = 'payroll_pending'
      context.payrollId = it.relatedEntityId
      advanced = advancedHref('/nominas', 'payroll_pending', { payrollId: it.relatedEntityId, month, year })
    } else if (it.type === 'missing_payroll') {
      resolverType = 'missing_payroll'
      advanced = advancedHref('/nominas', 'missing_payroll', { month, year })
    } else if (it.type === 'invoice_pending' && it.relatedEntityType === 'invoice' && it.relatedEntityId) {
      resolverType = 'invoice_pending'
      context.invoiceId = it.relatedEntityId
      advanced = advancedHref('/facturas', 'invoice_pending', { invoiceId: it.relatedEntityId, month, year })
    } else if (it.type === 'new_client' || it.type === 'similar_clients') {
      resolverType = 'generic'
      advanced = advancedHref('/clientes', it.type, {})
    } else if (it.type === 'new_worker') {
      resolverType = 'generic'
      advanced = advancedHref('/trabajadoras', 'new_worker', {})
    }

    return {
      id: it.id,
      type: it.type,
      title: it.title,
      description: it.description,
      status: it.status,
      createdAt: it.createdAt,
      resolverType,
      context,
      advancedHref: advanced,
      _month: 0, // DB items have no specific month
    }
  })

  const dynamic: any[] = []

  if (isAnnual && year) {
    // Annual mode: build dynamic items for every month, tag with _month for frontend grouping
    for (let m = 1; m <= 12; m++) {
      const monthItems = await buildDynamicForMonth(m, year)
      monthItems.forEach(item => dynamic.push({ ...item, _month: m }))
    }
  } else if (month && year) {
    const monthItems = await buildDynamicForMonth(month, year)
    monthItems.forEach(item => dynamic.push({ ...item, _month: month }))
  }

  return NextResponse.json({ items, dynamic, total: items.length + dynamic.length })
}

async function buildDynamicForMonth(month: number, year: number): Promise<any[]> {
  const dynamic: any[] = []

  // Pending / error invoices
  const pendingInvoices = await prisma.invoice.findMany({
    where: { month, year, status: { in: ['pending', 'error'] } },
    include: { client: true },
  })
  pendingInvoices.forEach(inv => {
    const isError = inv.status === 'error'
    dynamic.push({
      id: `inv_${inv.id}`,
      type: isError ? 'invoice_error' : 'invoice_pending',
      title: isError
        ? `Error al leer factura: ${inv.detectedClientName ?? inv.invoiceNumber ?? '?'}`
        : `Factura pendiente: ${inv.client?.displayName ?? inv.detectedClientName ?? inv.invoiceNumber ?? '?'}`,
      description: inv.parseError ?? (inv.status === 'pending' ? `${inv.client?.displayName ?? inv.detectedClientName ?? 'Cliente'} · ${formatAmount(inv.baseAmount)} · validar para contar como ingreso` : undefined),
      status: 'pending',
      resolverType: isError ? null : 'invoice_pending',
      context: { invoiceId: inv.id, month, year },
      advancedHref: advancedHref('/facturas', isError ? 'invoice_error' : 'invoice_pending', { invoiceId: inv.id, month, year }),
    })
  })

  // Workers with hours but no covering payroll (missing nómina)
  const hoursThisMonth = await prisma.hoursLog.findMany({
    where: { month, year, status: { not: 'ignored' }, workerId: { not: null }, totalHours: { gt: 0 } },
  })
  const workerIdsWithHours = [...new Set(hoursThisMonth.map(h => h.workerId!))]
  if (workerIdsWithHours.length > 0) {
    const coveringPayrolls = await prisma.payroll.findMany({
      where: { month, year, status: { in: ['validated', 'pending', 'not_available'] }, workerId: { in: workerIdsWithHours } },
    })
    const coveredWorkerIds = new Set(coveringPayrolls.map(p => p.workerId).filter(Boolean))
    const workers = await prisma.worker.findMany({
      where: { id: { in: workerIdsWithHours }, status: 'active' },
    })
    workers.forEach(w => {
      if (!coveredWorkerIds.has(w.id)) {
        dynamic.push({
          id: `missing_payroll_${w.id}_${month}_${year}`,
          type: 'missing_payroll',
          title: `Falta nómina: ${w.name}`,
          description: `${w.name} tiene horas registradas en ${month}/${year} pero no tiene coste empresa. Afecta a los ratios.`,
          status: 'pending',
          resolverType: 'missing_payroll',
          context: { workerId: w.id, month, year },
          advancedHref: advancedHref('/nominas', 'missing_payroll', { workerId: w.id, month, year }),
        })
      }
    })
  }

  // Expenses with unknown VAT treatment
  const unknownVat = await prisma.expense.findMany({
    where: { month, year, vatTreatment: 'unknown' },
  })
  unknownVat.forEach(e => {
    dynamic.push({
      id: `vat_unknown_${e.id}`,
      type: 'expense_vat_unknown',
      title: `IVA sin clasificar: ${e.concept}`,
      description: `Importe ${formatAmount(e.amount)} — el tratamiento IVA de este gasto requiere clasificación.`,
      status: 'pending',
      resolverType: 'vat_unknown',
      context: { expenseId: e.id, month, year },
      advancedHref: advancedHref('/gastos', 'vat_unknown', { expenseId: e.id, month, year }),
    })
  })

  // Bank transactions still unmatched (direction=unknown)
  const unmatchedBank = await prisma.bankTransaction.findMany({
    where: { month, year, status: { in: ['imported', 'unmatched', 'needs_review'] }, direction: 'unknown' },
  })
  unmatchedBank.forEach(t => {
    dynamic.push({
      id: `bank_${t.id}`,
      type: 'bank_unmatched',
      title: `Movimiento sin conciliar: ${t.description.slice(0, 50)}`,
      description: `${formatAmount(t.amount)} · sin clasificar como ingreso o gasto.`,
      status: 'pending',
      resolverType: 'bank_unmatched',
      context: { transactionId: t.id, month, year },
      advancedHref: advancedHref('/banco', 'bank_unmatched', { transactionId: t.id, month, year }),
    })
  })

  return dynamic
}

function formatAmount(v: number | null | undefined): string {
  if (v == null) return '—'
  return `${v.toFixed(2)}€`
}

// PATCH — used for explicit acknowledgment of informational ReviewItems.
export async function PATCH(req: NextRequest) {
  const { id, status, reason } = await req.json()
  const item = await prisma.reviewItem.findUnique({ where: { id } })
  if (!item) return NextResponse.json({ error: 'Elemento no encontrado' }, { status: 404 })

  if (status === 'dismissed') {
    if (!reason) return NextResponse.json({ error: 'Indica un motivo para ignorar' }, { status: 422 })
    const updated = await prisma.reviewItem.update({
      where: { id },
      data: { status: 'dismissed', dismissedReason: reason, dismissedAt: new Date(), dismissedBy: 'manual' },
    })
    return NextResponse.json(updated)
  }

  if (status === 'resolved') {
    const UNRESOLVED = ['pending', 'error', 'duplicate']
    if (item.relatedEntityType === 'payroll' && item.relatedEntityId) {
      const p = await prisma.payroll.findUnique({ where: { id: item.relatedEntityId } })
      if (p && UNRESOLVED.includes(p.status)) {
        return NextResponse.json({ error: `La nómina sigue sin resolver (estado: ${p.status}) — corrígela antes de marcar resuelto` }, { status: 422 })
      }
    }
    if (item.relatedEntityType === 'invoice' && item.relatedEntityId) {
      const inv = await prisma.invoice.findUnique({ where: { id: item.relatedEntityId } })
      if (inv && UNRESOLVED.includes(inv.status)) {
        return NextResponse.json({ error: `La factura sigue sin resolver (estado: ${inv.status}) — corrígela antes de marcar resuelto` }, { status: 422 })
      }
    }
    const updated = await prisma.reviewItem.update({
      where: { id },
      data: { status: 'resolved', resolvedAt: new Date() },
    })
    return NextResponse.json(updated)
  }

  const updated = await prisma.reviewItem.update({
    where: { id },
    data: { status: status ?? 'pending', resolvedAt: null },
  })
  return NextResponse.json(updated)
}
