import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { resolveClientAssignment, type DefaultAssignmentLike } from '@/lib/client-assignments'

// POST /api/horas/patterns — generate suggested assignments for a target month.
// Body: { targetMonth, targetYear, sourceMonth, sourceYear }
//
// Fuente preferente: ClientDefaultAssignment (asignación habitual) vigente en el
// mes destino. Para clientes sin habitual se usa el mes origen (p.ej. enero) como
// plantilla. Una sustitución temporal vigente hace que la sugerencia use la sustituta.
// Nunca sobrescribe WorkAssignments confirmados.
export async function POST(req: NextRequest) {
  const { targetMonth, targetYear, sourceMonth, sourceYear } = await req.json()

  // Load source month assignments (fallback template)
  const source = await prisma.workAssignment.findMany({
    where: { month: sourceMonth, year: sourceYear, status: { not: 'rejected' } },
    include: { client: true, worker: true },
  })

  // Load active default assignments — preferred source per client.
  const defaultsRaw = await prisma.clientDefaultAssignment.findMany({
    where: { status: 'active' },
    include: { primaryWorker: true, substituteWorker: true },
  })
  const defaultsByClient: Record<string, DefaultAssignmentLike[]> = {}
  for (const d of defaultsRaw) {
    ;(defaultsByClient[d.clientId] ??= []).push(d as unknown as DefaultAssignmentLike)
  }

  if (source.length === 0 && defaultsRaw.length === 0) {
    return NextResponse.json({ error: `No hay asignaciones habituales ni en ${sourceMonth}/${sourceYear}` }, { status: 422 })
  }

  // Load invoices to cross-reference amounts (for tolerance check)
  const targetInvoices = await prisma.invoice.findMany({
    where: { month: targetMonth, year: targetYear, clientId: { not: null }, status: { not: 'ignored' } },
  })
  const sourceInvoices = await prisma.invoice.findMany({
    where: { month: sourceMonth, year: sourceYear, clientId: { not: null }, status: { not: 'ignored' } },
  })

  const sourceAmountByClient: Record<string, number> = {}
  for (const inv of sourceInvoices) {
    if (inv.clientId) sourceAmountByClient[inv.clientId] = (sourceAmountByClient[inv.clientId] ?? 0) + (inv.baseAmount ?? 0)
  }
  const targetAmountByClient: Record<string, number> = {}
  for (const inv of targetInvoices) {
    if (inv.clientId) targetAmountByClient[inv.clientId] = (targetAmountByClient[inv.clientId] ?? 0) + (inv.baseAmount ?? 0)
  }

  let created = 0, skipped = 0, clear = 0, review = 0, needsReview = 0, fromDefault = 0

  // The literal " · revisar" marker in notes is what the bulk-confirm filters out.
  function toleranceSuffix(clientId: string): string {
    const srcAmt = sourceAmountByClient[clientId] ?? 0
    const tgtAmt = targetAmountByClient[clientId] ?? 0
    if (srcAmt > 0 && tgtAmt > 0) {
      const changePct = Math.abs(tgtAmt - srcAmt) / srcAmt
      if (changePct > 0.15) { needsReview++; return ` · cambio facturación ${(changePct * 100).toFixed(0)}% · revisar (no confirmar en bloque)` }
      if (changePct > 0.05) { review++; return ` · cambio facturación ${(changePct * 100).toFixed(0)}% · revisar` }
    }
    clear++
    return ''
  }

  async function upsertSuggestion(clientId: string, workerId: string, hours: number | null, weeklyHours: number | null, notes: string) {
    const existing = await prisma.workAssignment.findFirst({
      where: { clientId, workerId, month: targetMonth, year: targetYear },
    })
    if (existing?.status === 'confirmed') { skipped++; return false }
    if (existing) {
      await prisma.workAssignment.update({
        where: { id: existing.id },
        data: { hours, weeklyHours, source: 'copied_from_pattern', status: 'suggested', notes },
      })
    } else {
      await prisma.workAssignment.create({
        data: { clientId, workerId, month: targetMonth, year: targetYear, hours, weeklyHours, isTemporary: false, source: 'copied_from_pattern', status: 'suggested', notes },
      })
    }
    created++
    return true
  }

  // 1. Clients with an active habitual covering the target month → use it (preferred).
  const handledByDefault = new Set<string>()
  for (const clientId of Object.keys(defaultsByClient)) {
    const resolved = resolveClientAssignment(defaultsByClient[clientId], targetMonth, targetYear)
    const worker = resolved.effectiveWorker // titular o sustituta temporal vigente
    if (!resolved.activeDefault || !worker) continue
    handledByDefault.add(clientId)
    const monthly = resolved.monthlyHoursDefault ?? (resolved.weeklyHoursDefault != null ? Math.round(resolved.weeklyHoursDefault * 4.2 * 100) / 100 : null)
    const weekly = resolved.weeklyHoursDefault ?? (resolved.monthlyHoursDefault != null ? Math.round((resolved.monthlyHoursDefault / 4.2) * 100) / 100 : null)
    const base = resolved.isSubstituted
      ? `Sugerida desde habitual (sustituta temporal ${worker.name})`
      : `Sugerida desde asignación habitual`
    await upsertSuggestion(clientId, worker.id, monthly, weekly, base + toleranceSuffix(clientId))
    fromDefault++
  }

  // 2. Remaining clients → fall back to the source-month template.
  for (const asgn of source) {
    if (handledByDefault.has(asgn.clientId)) continue // habitual ya tiene prioridad
    await upsertSuggestion(asgn.clientId, asgn.workerId, asgn.hours ?? null, asgn.weeklyHours ?? null, `Copiado desde ${sourceMonth}/${sourceYear}` + toleranceSuffix(asgn.clientId))
  }

  return NextResponse.json({ created, skipped, clear, review, needsReview, fromDefault, sourceMonth, sourceYear, targetMonth, targetYear })
}

// PATCH /api/horas/patterns — confirm ONLY the clear suggestions:
// copied_from_pattern, status suggested, change <= 5% (no "revisar" marker).
export async function PATCH(req: NextRequest) {
  const { month, year } = await req.json()
  const result = await prisma.workAssignment.updateMany({
    where: {
      month, year,
      status: 'suggested',
      source: 'copied_from_pattern',
      NOT: { notes: { contains: 'revisar' } },
    },
    data: { status: 'confirmed' },
  })
  return NextResponse.json({ confirmed: result.count })
}
