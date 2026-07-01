import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { unlink } from 'fs/promises'
import { existsSync } from 'fs'

// DELETE /api/facturas/bulk
// Body: { action: 'delete' | 'ignore', filter: 'status' | 'month' | 'batch' | 'ids', status?, month?, year?, batchId?, ids?, deleteFiles? }
export async function DELETE(req: NextRequest) {
  const body = await req.json()
  const { filter, status, month, year, batchId, ids, deleteFiles = false } = body

  let where: any = {}
  if (filter === 'status' && status) where = { status }
  else if (filter === 'month' && month && year) where = { month, year }
  else if (filter === 'batch' && batchId) where = { importBatchId: batchId }
  else if (filter === 'ids' && ids?.length) where = { id: { in: ids } }
  else if (filter === 'excel') where = { source: 'excel_import' }
  else if (filter === 'no_date') where = { month: null }
  else if (filter === 'error') where = { status: 'error' }
  else {
    return NextResponse.json({ error: 'Invalid filter' }, { status: 400 })
  }

  // Count before deletion
  const count = await prisma.invoice.count({ where })

  // Optionally delete physical files
  if (deleteFiles) {
    const invoicesWithFiles = await prisma.invoice.findMany({
      where,
      include: { file: true },
    })
    for (const inv of invoicesWithFiles) {
      if (inv.file?.storedPath && existsSync(inv.file.storedPath)) {
        try { await unlink(inv.file.storedPath) } catch { /* ignore */ }
      }
    }
  }

  // Resolve associated review items
  const invoiceIds = await prisma.invoice.findMany({ where, select: { id: true } })
  const idList = invoiceIds.map(i => i.id)
  if (idList.length > 0) {
    await prisma.reviewItem.updateMany({
      where: { relatedEntityType: 'invoice', relatedEntityId: { in: idList } },
      data: { status: 'resolved', resolvedAt: new Date() },
    })
  }

  await prisma.invoice.deleteMany({ where })

  return NextResponse.json({ deleted: count })
}

// PATCH /api/facturas/bulk — bulk status update
export async function PATCH(req: NextRequest) {
  const body = await req.json()
  const { ids, action, month, year } = body

  // validate_clear: find all pending invoices with complete data and validate them
  if (action === 'validate_clear') {
    const where: any = {
      status: 'pending',
      confidence: { gte: 0.7 },
      clientId: { not: null },
      needsPeriodReview: false,
      baseAmount: { gt: 0 },
      month: { not: null },
    }
    if (month && year) { where.month = month; where.year = year }

    const clearInvoices = await prisma.invoice.findMany({ where, select: { id: true } })
    const clearIds = clearInvoices.map(i => i.id)
    if (clearIds.length > 0) {
      await prisma.invoice.updateMany({ where: { id: { in: clearIds } }, data: { status: 'validated' } })
      await prisma.reviewItem.updateMany({
        where: { relatedEntityType: 'invoice', relatedEntityId: { in: clearIds }, status: 'pending' },
        data: { status: 'resolved', resolvedAt: new Date() },
      })
    }
    return NextResponse.json({ updated: clearIds.length })
  }

  if (!ids?.length) return NextResponse.json({ error: 'No ids provided' }, { status: 400 })

  const updates: any = {}
  if (action === 'validate') updates.status = 'validated'
  else if (action === 'ignore') updates.status = 'ignored'
  else if (action === 'pending') updates.status = 'pending'
  else if (action === 'set_month' && month && year) {
    updates.month = month
    updates.year = year
  } else {
    return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  }

  await prisma.invoice.updateMany({ where: { id: { in: ids } }, data: updates })

  if (action === 'validate' || action === 'ignore') {
    await prisma.reviewItem.updateMany({
      where: { relatedEntityType: 'invoice', relatedEntityId: { in: ids }, status: 'pending' },
      data: { status: 'resolved', resolvedAt: new Date() },
    })
  }

  return NextResponse.json({ updated: ids.length })
}
