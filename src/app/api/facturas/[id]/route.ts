import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const body = await req.json()
  const invoice = await prisma.invoice.update({
    where: { id },
    data: {
      status: body.status,
      clientId: body.clientId,
      detectedClientName: body.detectedClientName,
      invoiceNumber: body.invoiceNumber,
      date: body.date ? new Date(body.date) : undefined,
      month: body.month,
      year: body.year,
      baseAmount: body.baseAmount,
      vatAmount: body.vatAmount,
      totalAmount: body.totalAmount,
      notes: body.notes,
    },
    include: { client: true },
  })

  // Resolve review item if validating
  if (body.status === 'validated' || body.status === 'ignored') {
    await prisma.reviewItem.updateMany({
      where: { relatedEntityType: 'invoice', relatedEntityId: id, status: 'pending' },
      data: { status: 'resolved', resolvedAt: new Date() },
    })
  }

  return NextResponse.json(invoice)
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  await prisma.invoice.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
