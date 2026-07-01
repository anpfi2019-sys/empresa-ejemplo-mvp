import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const month = searchParams.get('month') ? parseInt(searchParams.get('month')!) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined
  const category = searchParams.get('category') ?? undefined

  const where: any = {}
  if (month) where.month = month
  if (year) where.year = year
  if (category) where.category = category

  const expenses = await prisma.expense.findMany({
    where,
    orderBy: [{ year: 'desc' }, { month: 'desc' }, { concept: 'asc' }],
    include: { importBatch: true },
  })

  // Last import batch
  const lastBatch = await prisma.importBatch.findFirst({
    where: { batchType: 'excel' },
    orderBy: { importedAt: 'desc' },
    include: { file: true },
  })

  return NextResponse.json({ expenses, lastBatch })
}

export async function PATCH(req: NextRequest) {
  const { id, category, concept } = await req.json()
  const expense = await prisma.expense.update({
    where: { id },
    data: { category, concept },
  })
  return NextResponse.json(expense)
}
