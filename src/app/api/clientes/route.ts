import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const monthRaw = searchParams.get('month')
  const month = monthRaw !== null && monthRaw !== '' ? parseInt(monthRaw) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined
  // month === 0 → vista anual (todo el año seleccionado)
  const isAnnual = month === 0 && !!year

  // Filtro de facturas/asignaciones según modo:
  //  - mes concreto → solo ese mes
  //  - todo el año  → todo el año
  //  - sin periodo  → últimas 5 facturas (compat)
  const invoiceFilter = isAnnual
    ? { where: { year }, orderBy: [{ month: 'asc' as const }] }
    : month && year
      ? { where: { month, year } }
      : { orderBy: { date: 'desc' as const }, take: 5 }

  const assignmentFilter = isAnnual
    ? { where: { year }, include: { worker: true } }
    : month && year
      ? { where: { month, year }, include: { worker: true } }
      : false

  const clients = await prisma.client.findMany({
    where: { status: 'active' },
    include: {
      aliases: true,
      invoices: invoiceFilter,
      workAssignments: assignmentFilter,
      // Asignaciones habituales (titular + sustituta) — siempre, para mostrar
      // la trabajadora aunque ese mes no tenga WorkAssignment confirmado.
      defaultAssignments: {
        include: { primaryWorker: true, substituteWorker: true },
        orderBy: [{ effectiveFromYear: 'desc' }, { effectiveFromMonth: 'desc' }],
      },
    },
    orderBy: { displayName: 'asc' },
  })

  return NextResponse.json(clients)
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const client = await prisma.client.create({
    data: {
      displayName: body.displayName,
      legalName: body.legalName ?? body.displayName,
      notes: body.notes,
      status: 'active',
    },
  })
  if (body.alias) {
    await prisma.clientAlias.create({ data: { clientId: client.id, alias: body.alias } })
  }
  return NextResponse.json(client, { status: 201 })
}
