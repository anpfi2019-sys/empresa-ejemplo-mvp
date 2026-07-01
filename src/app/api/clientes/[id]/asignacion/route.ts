import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { monthIndex, fromMonthIndex } from '@/lib/client-assignments'

// POST /api/clientes/[id]/asignacion
// Aplica un cambio de asignación de trabajadoras según el modo elegido.
//
// Body:
//   {
//     mode: 'this_month' | 'from_now' | 'temp_substitution' | 'fixed_change' | 'reinforcement',
//     primaryWorkerId?, substituteWorkerId?,
//     weeklyHours?, monthlyHours?,
//     fromMonth, fromYear, toMonth?, toYear?,
//     hours?,                  // WorkAssignment (this_month / reinforcement)
//     reinforcementWorkerId?,  // segunda trabajadora (reinforcement)
//     notes?
//   }
//
// Reglas:
//  1. this_month       → WorkAssignment solo de ese mes. No toca habitual.
//  2. from_now         → cierra habitual anterior en (mes-1), crea nueva desde ese mes.
//  3. temp_substitution→ sustituta solo en el rango. Mantiene la habitual.
//  4. fixed_change     → igual que from_now (cambio fijo de habitual).
//  5. reinforcement    → segunda WorkAssignment (refuerzo) ese mes. No toca habitual.

function appendNote(existing: string | null | undefined, addition?: string): string | undefined {
  const a = (addition ?? '').trim()
  if (!a) return existing ?? undefined
  return existing ? `${existing} · ${a}` : a
}

// Cierra cualquier habitual (kind=default) activa relativa a la nueva fecha de inicio
// y crea una nueva habitual abierta desde (fromMonth, fromYear). No toca meses previos.
async function closeAndOpenDefault(
  clientId: string,
  fromMonth: number,
  fromYear: number,
  data: {
    primaryWorkerId: string | null
    substituteWorkerId: string | null
    weeklyHoursDefault: number | null
    monthlyHoursDefault: number | null
    notes?: string
  },
) {
  const fromIdx = monthIndex(fromMonth, fromYear)
  const actives = await prisma.clientDefaultAssignment.findMany({
    where: { clientId, kind: 'default', status: 'active' },
  })
  for (const row of actives) {
    const rowFromIdx = monthIndex(row.effectiveFromMonth, row.effectiveFromYear)
    if (rowFromIdx >= fromIdx) {
      // Empezaba en o después de la nueva → queda reemplazada por completo.
      await prisma.clientDefaultAssignment.update({
        where: { id: row.id },
        data: { status: 'inactive', notes: appendNote(row.notes, 'Reemplazada por nueva habitual') },
      })
    } else {
      // Empezaba antes → se cierra el mes anterior al nuevo inicio (preserva el pasado).
      const prev = fromMonthIndex(fromIdx - 1)
      await prisma.clientDefaultAssignment.update({
        where: { id: row.id },
        data: { effectiveToMonth: prev.month, effectiveToYear: prev.year },
      })
    }
  }
  return prisma.clientDefaultAssignment.create({
    data: {
      clientId,
      kind: 'default',
      status: 'active',
      source: 'manual',
      effectiveFromMonth: fromMonth,
      effectiveFromYear: fromYear,
      ...data,
    },
  })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: clientId } = await params
  const client = await prisma.client.findUnique({ where: { id: clientId } })
  if (!client) return NextResponse.json({ error: 'Cliente no encontrado' }, { status: 404 })

  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Cuerpo inválido' }, { status: 400 }) }

  const mode: string = body.mode
  const fromMonth: number = parseInt(body.fromMonth)
  const fromYear: number = parseInt(body.fromYear)
  const notes: string | undefined = body.notes || undefined

  if (!mode) return NextResponse.json({ error: 'Falta el modo de aplicación' }, { status: 400 })
  if (!fromMonth || !fromYear) return NextResponse.json({ error: 'Falta mes/año de inicio' }, { status: 400 })

  const num = (v: any) => (v !== undefined && v !== null && v !== '' ? parseFloat(String(v)) : null)
  const weeklyHours = num(body.weeklyHours)
  const monthlyHours = num(body.monthlyHours)
  const hours = num(body.hours)

  try {
    switch (mode) {
      // 1. Solo este mes — WorkAssignment puntual, sin tocar la habitual.
      case 'this_month': {
        if (!body.primaryWorkerId) return NextResponse.json({ error: 'Elige la trabajadora' }, { status: 422 })
        await prisma.workAssignment.upsert({
          where: { clientId_workerId_month_year: { clientId, workerId: body.primaryWorkerId, month: fromMonth, year: fromYear } },
          update: { hours, weeklyHours, source: 'manual', status: 'confirmed', isTemporary: false, notes: appendNote(undefined, `Asignación puntual. ${notes ?? ''}`) },
          create: { clientId, workerId: body.primaryWorkerId, month: fromMonth, year: fromYear, hours, weeklyHours, source: 'manual', status: 'confirmed', isTemporary: false, notes: appendNote(undefined, `Asignación puntual. ${notes ?? ''}`) },
        })
        return NextResponse.json({ ok: true, mode, message: 'Asignación aplicada solo a este mes.' })
      }

      // 2/4. Desde este mes en adelante / cambio fijo — nueva habitual.
      case 'from_now':
      case 'fixed_change': {
        if (!body.primaryWorkerId) return NextResponse.json({ error: 'Elige la trabajadora habitual' }, { status: 422 })
        const label = mode === 'fixed_change' ? 'Cambio fijo de habitual' : 'Habitual desde este mes'
        const row = await closeAndOpenDefault(clientId, fromMonth, fromYear, {
          primaryWorkerId: body.primaryWorkerId,
          substituteWorkerId: body.substituteWorkerId || null,
          weeklyHoursDefault: weeklyHours,
          monthlyHoursDefault: monthlyHours,
          notes: appendNote(undefined, `${label}. ${notes ?? ''}`),
        })
        return NextResponse.json({ ok: true, mode, assignmentId: row.id, message: `${label} aplicado desde ${fromMonth}/${fromYear}. No se han modificado meses anteriores.` })
      }

      // 3. Sustitución temporal — sustituta en un rango, sin tocar la habitual.
      case 'temp_substitution': {
        if (!body.substituteWorkerId) return NextResponse.json({ error: 'Elige la trabajadora sustituta' }, { status: 422 })
        const toMonth = body.toMonth ? parseInt(body.toMonth) : null
        const toYear = body.toYear ? parseInt(body.toYear) : null
        if (!toMonth || !toYear) return NextResponse.json({ error: 'La sustitución temporal necesita mes/año de fin' }, { status: 422 })
        if (monthIndex(toMonth, toYear) < monthIndex(fromMonth, fromYear)) {
          return NextResponse.json({ error: 'El fin de la sustitución no puede ser anterior al inicio' }, { status: 422 })
        }
        // Titular de referencia: el de la habitual activa al inicio del rango (si existe).
        const activeDefaults = await prisma.clientDefaultAssignment.findMany({
          where: { clientId, kind: 'default', status: 'active' },
        })
        const fromIdx = monthIndex(fromMonth, fromYear)
        const covering = activeDefaults.find(d => {
          const df = monthIndex(d.effectiveFromMonth, d.effectiveFromYear)
          const dt = d.effectiveToMonth && d.effectiveToYear ? monthIndex(d.effectiveToMonth, d.effectiveToYear) : Infinity
          return df <= fromIdx && fromIdx <= dt
        })
        const row = await prisma.clientDefaultAssignment.create({
          data: {
            clientId,
            kind: 'temporary_substitution',
            status: 'active',
            source: 'manual',
            primaryWorkerId: covering?.primaryWorkerId ?? null, // referencia: a quién sustituye
            substituteWorkerId: body.substituteWorkerId,
            weeklyHoursDefault: weeklyHours,
            monthlyHoursDefault: monthlyHours,
            effectiveFromMonth: fromMonth,
            effectiveFromYear: fromYear,
            effectiveToMonth: toMonth,
            effectiveToYear: toYear,
            notes: appendNote(undefined, `Sustitución temporal. ${notes ?? ''}`),
          },
        })
        return NextResponse.json({ ok: true, mode, assignmentId: row.id, message: `Sustitución temporal de ${fromMonth}/${fromYear} a ${toMonth}/${toYear}. La trabajadora habitual se mantiene.` })
      }

      // 5. Refuerzo — segunda trabajadora ese mes (WorkAssignment adicional).
      case 'reinforcement': {
        const reinforcementWorkerId = body.reinforcementWorkerId || body.primaryWorkerId
        if (!reinforcementWorkerId) return NextResponse.json({ error: 'Elige la trabajadora de refuerzo' }, { status: 422 })
        await prisma.workAssignment.upsert({
          where: { clientId_workerId_month_year: { clientId, workerId: reinforcementWorkerId, month: fromMonth, year: fromYear } },
          update: { hours, weeklyHours, source: 'manual', status: 'confirmed', isTemporary: false, notes: appendNote(undefined, `Refuerzo / segunda trabajadora. ${notes ?? ''}`) },
          create: { clientId, workerId: reinforcementWorkerId, month: fromMonth, year: fromYear, hours, weeklyHours, source: 'manual', status: 'confirmed', isTemporary: false, notes: appendNote(undefined, `Refuerzo / segunda trabajadora. ${notes ?? ''}`) },
        })
        return NextResponse.json({ ok: true, mode, message: `Refuerzo añadido para ${fromMonth}/${fromYear}.` })
      }

      default:
        return NextResponse.json({ error: `Modo no soportado: ${mode}` }, { status: 400 })
    }
  } catch (err) {
    console.error('Asignación error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}

// DELETE /api/clientes/[id]/asignacion?assignmentId=...
// Desactiva una asignación habitual / sustitución (no borra histórico de meses).
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: clientId } = await params
  const { searchParams } = new URL(req.url)
  const assignmentId = searchParams.get('assignmentId')
  if (!assignmentId) return NextResponse.json({ error: 'Falta assignmentId' }, { status: 400 })
  const row = await prisma.clientDefaultAssignment.findUnique({ where: { id: assignmentId } })
  if (!row || row.clientId !== clientId) return NextResponse.json({ error: 'Asignación no encontrada' }, { status: 404 })
  await prisma.clientDefaultAssignment.update({
    where: { id: assignmentId },
    data: { status: 'inactive', notes: appendNote(row.notes, 'Desactivada manualmente') },
  })
  return NextResponse.json({ ok: true })
}
