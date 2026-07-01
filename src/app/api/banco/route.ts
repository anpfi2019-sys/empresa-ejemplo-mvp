import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { validateConcreteBankMatch } from '@/lib/bank-reconciliation'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const month = searchParams.get('month') ? parseInt(searchParams.get('month')!) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : 2026
  const direction = searchParams.get('direction') ?? undefined
  const status = searchParams.get('status') ?? undefined

  const where: Record<string, unknown> = { year }
  if (month) where.month = month
  if (direction) where.direction = direction
  if (status) where.status = status

  const transactions = await prisma.bankTransaction.findMany({
    where,
    orderBy: [{ month: 'asc' }, { date: 'asc' }],
  })

  // Build summary per month. Transfers (traspasos) are tracked apart — they are
  // neither income nor expense and do not affect the net bank flow.
  const months: Record<number, {
    month: number
    totalIncome: number
    totalExpense: number
    totalTransfers: number
    transferCount: number
    unknownCount: number
    transactionCount: number
  }> = {}

  for (const t of transactions) {
    if (!months[t.month]) {
      months[t.month] = { month: t.month, totalIncome: 0, totalExpense: 0, totalTransfers: 0, transferCount: 0, unknownCount: 0, transactionCount: 0 }
    }
    const m = months[t.month]
    m.transactionCount++
    if (t.category === 'transfer' || t.direction === 'transfer') { m.totalTransfers += t.amount; m.transferCount++ }
    else if (t.direction === 'income') m.totalIncome += t.amount
    else if (t.direction === 'expense') m.totalExpense += t.amount
    else m.unknownCount++
  }

  return NextResponse.json({
    transactions,
    summary: Object.values(months).sort((a, b) => a.month - b.month),
    total: transactions.length,
  })
}

export async function PATCH(req: NextRequest) {
  const body = await req.json()
  const { id, direction, status, category, matchedEntityType, matchedEntityId, notes } = body

  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 })

  if (status === 'matched') {
    const existing = await prisma.bankTransaction.findUnique({ where: { id } })
    const nextType = matchedEntityType !== undefined ? matchedEntityType : existing?.matchedEntityType
    const nextId = matchedEntityId !== undefined ? matchedEntityId : existing?.matchedEntityId
    if (!['invoice', 'expense', 'payroll'].includes(nextType ?? '')) {
      return NextResponse.json({ error: 'Un movimiento conciliado debe apuntar a factura, gasto o nomina.' }, { status: 422 })
    }
    const error = await validateConcreteBankMatch(prisma, nextType, nextId)
    if (error) return NextResponse.json({ error }, { status: 422 })
  }

  const updated = await prisma.bankTransaction.update({
    where: { id },
    data: {
      ...(direction !== undefined && { direction }),
      ...(status !== undefined && { status }),
      ...(category !== undefined && { category }),
      ...(matchedEntityType !== undefined && { matchedEntityType }),
      ...(matchedEntityId !== undefined && { matchedEntityId }),
      ...(notes !== undefined && { notes }),
    },
  })

  return NextResponse.json({ success: true, transaction: updated })
}
