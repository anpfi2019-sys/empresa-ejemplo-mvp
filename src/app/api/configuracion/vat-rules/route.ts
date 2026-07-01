import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const rules = await prisma.vatRule.findMany({ orderBy: [{ vatTreatment: 'asc' }, { concept: 'asc' }] })
  return NextResponse.json(rules)
}

export async function PATCH(req: NextRequest) {
  const { id, vatRate, vatTreatment, vatDeductible, notes } = await req.json()
  const rule = await prisma.vatRule.update({
    where: { id },
    data: { vatRate, vatTreatment, vatDeductible, notes: notes ?? null },
  })
  return NextResponse.json(rule)
}

export async function POST(req: NextRequest) {
  const { concept, vatRate, vatTreatment, vatDeductible, notes } = await req.json()
  const rule = await prisma.vatRule.create({
    data: { concept, vatRate: vatRate ?? 0, vatTreatment, vatDeductible: vatDeductible ?? false, notes: notes ?? null },
  })
  return NextResponse.json(rule, { status: 201 })
}

export async function DELETE(req: NextRequest) {
  const { id } = await req.json()
  await prisma.vatRule.delete({ where: { id } })
  return NextResponse.json({ ok: true })
}
