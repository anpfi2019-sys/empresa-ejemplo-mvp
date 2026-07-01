import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const client = await prisma.client.findUnique({
    where: { id },
    include: {
      aliases: true,
      invoices: { orderBy: [{ year: 'desc' }, { month: 'desc' }] },
      workAssignments: { include: { worker: true }, orderBy: [{ year: 'desc' }, { month: 'desc' }] },
      defaultAssignments: {
        include: { primaryWorker: true, substituteWorker: true },
        orderBy: [{ effectiveFromYear: 'desc' }, { effectiveFromMonth: 'desc' }],
      },
    },
  })
  if (!client) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(client)
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json()
  const client = await prisma.client.update({
    where: { id },
    data: {
      displayName: body.displayName,
      legalName: body.legalName,
      notes: body.notes,
      status: body.status,
    },
  })
  return NextResponse.json(client)
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await prisma.client.update({ where: { id }, data: { status: 'inactive' } })
  return NextResponse.json({ ok: true })
}
