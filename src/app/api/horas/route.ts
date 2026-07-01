import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const month = searchParams.get('month') ? parseInt(searchParams.get('month')!) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined

  const where: any = {}
  if (month) where.month = month
  if (year) where.year = year

  const assignments = await prisma.workAssignment.findMany({
    where,
    include: { client: true, worker: true },
    orderBy: [{ client: { displayName: 'asc' } }, { worker: { name: 'asc' } }],
  })

  // Get all clients with validated invoices in this period
  const invoices = month && year
    ? await prisma.invoice.findMany({ where: { month, year, status: 'validated' }, include: { client: true } })
    : []

  // Clients with invoices but no assignments
  const clientsWithHours = new Set(assignments.map(a => a.clientId))
  const clientsNeedingHours = invoices
    .filter(i => i.clientId && !clientsWithHours.has(i.clientId))
    .map(i => ({ clientId: i.clientId, clientName: i.client?.displayName ?? i.detectedClientName }))
    .filter((v, i, a) => a.findIndex(x => x.clientId === v.clientId) === i)

  return NextResponse.json({ assignments, clientsNeedingHours })
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const assignment = await prisma.workAssignment.upsert({
    where: {
      clientId_workerId_month_year: {
        clientId: body.clientId,
        workerId: body.workerId,
        month: body.month,
        year: body.year,
      },
    },
    update: { hours: body.hours, weeklyHours: body.weeklyHours, notes: body.notes },
    create: {
      clientId: body.clientId,
      workerId: body.workerId,
      month: body.month,
      year: body.year,
      hours: body.hours,
      weeklyHours: body.weeklyHours,
      isTemporary: body.isTemporary ?? false,
      notes: body.notes,
    },
    include: { client: true, worker: true },
  })
  return NextResponse.json(assignment, { status: 201 })
}

export async function DELETE(req: NextRequest) {
  const { id } = await req.json()
  await prisma.workAssignment.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
