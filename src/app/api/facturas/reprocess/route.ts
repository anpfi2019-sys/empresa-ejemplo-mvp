import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { parseInvoicePDF } from '@/lib/pdf-parser'
import { readFile, existsSync } from 'fs'
import { promisify } from 'util'

const readFileAsync = promisify(readFile)

// POST /api/facturas/reprocess
// Body: { filter: 'all' | 'error' | 'no_date' | 'no_client' | 'no_amount' | 'needs_review' | 'ids', ids?: string[] }
// Re-reads PDF files with the updated parser and updates invoice records.
// After this run, month/year = service period (detected from description).
export async function POST(req: NextRequest) {
  const body = await req.json()
  const { filter = 'error', ids } = body

  let where: any = { NOT: { status: 'ignored' } }
  if (filter === 'error') where = { status: 'error' }
  else if (filter === 'no_date') where = { month: null }
  else if (filter === 'no_client') where = { clientId: null, NOT: { status: 'ignored' } }
  else if (filter === 'no_amount') where = { baseAmount: null, NOT: { status: 'ignored' } }
  else if (filter === 'needs_review') where = { needsPeriodReview: true, NOT: { status: 'ignored' } }
  else if (filter === 'ids' && ids?.length) where = { id: { in: ids } }

  const invoices = await prisma.invoice.findMany({
    where,
    include: { file: true },
  })

  const totals = { total: invoices.length, updated: 0, noFile: 0, parseError: 0, skipped: 0 }

  // Pre-fetch clients once
  const allClients = await prisma.client.findMany({
    where: { status: 'active' },
    include: { aliases: true },
  })

  for (const invoice of invoices) {
    if (!invoice.file?.storedPath) { totals.noFile++; continue }

    const fs = require('fs')
    if (!fs.existsSync(invoice.file.storedPath)) { totals.noFile++; continue }

    let buffer: Buffer
    try {
      buffer = await readFileAsync(invoice.file.storedPath)
    } catch {
      totals.noFile++
      continue
    }

    const parsed = await parseInvoicePDF(buffer)

    if (parsed.confidence === 0 && parsed.parseError) {
      await prisma.invoice.update({
        where: { id: invoice.id },
        data: { parseError: parsed.parseError, status: 'error' },
      })
      totals.parseError++
      continue
    }

    // If still no date at all, preserve existing month if set (may have been manually fixed)
    const newMonth = parsed.month ?? (invoice.month ?? undefined)
    const newYear = parsed.year ?? (invoice.year ?? undefined)

    if (!newMonth && !invoice.month) {
      await prisma.invoice.update({
        where: { id: invoice.id },
        data: {
          invoiceNumber: parsed.invoiceNumber ?? invoice.invoiceNumber ?? undefined,
          detectedClientName: parsed.clientName ?? invoice.detectedClientName ?? undefined,
          baseAmount: parsed.baseAmount ?? invoice.baseAmount ?? undefined,
          vatAmount: parsed.vatAmount ?? invoice.vatAmount ?? undefined,
          totalAmount: parsed.totalAmount ?? invoice.totalAmount ?? undefined,
          confidence: parsed.confidence,
          description: parsed.description ?? undefined,
          parseError: 'No se pudo detectar la fecha — asignar mes manualmente',
          status: 'error',
        },
      })
      totals.parseError++
      continue
    }

    // Client matching
    let clientId = invoice.clientId
    const newClientName = parsed.clientName ?? invoice.detectedClientName
    if (!clientId && newClientName) {
      const norm = newClientName.trim().toUpperCase()
      const match = allClients.find(c =>
        c.displayName.toUpperCase() === norm ||
        c.aliases.some(a => a.alias.toUpperCase() === norm)
      )
      if (match) clientId = match.id
    }

    const newStatus = (!newMonth || !newYear)
      ? 'error'
      : parsed.confidence >= 0.6
      ? 'pending'
      : 'error'

    await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        invoiceNumber: parsed.invoiceNumber ?? invoice.invoiceNumber ?? undefined,
        date: parsed.date ? new Date(parsed.date) : invoice.date ?? undefined,
        // Issue date fields
        issueMonth: parsed.issueMonth ?? undefined,
        issueYear: parsed.issueYear ?? undefined,
        // Service period — this is what the dashboard uses for income
        month: newMonth,
        year: newYear,
        servicePeriodSource: parsed.servicePeriodSource ?? undefined,
        servicePeriodConfidence: parsed.servicePeriodConfidence ?? undefined,
        needsPeriodReview: parsed.needsPeriodReview ?? false,
        description: parsed.description ?? undefined,
        // Client
        detectedClientName: newClientName ?? undefined,
        clientId: clientId ?? undefined,
        // Amounts
        baseAmount: parsed.baseAmount ?? invoice.baseAmount ?? undefined,
        vatAmount: parsed.vatAmount ?? invoice.vatAmount ?? undefined,
        totalAmount: parsed.totalAmount ?? invoice.totalAmount ?? undefined,
        confidence: parsed.confidence,
        status: newStatus,
        parseError: parsed.parseError ?? null,
        notes: !newMonth ? 'Sin fecha detectada — asignar mes manualmente' : undefined,
      },
    })

    totals.updated++
  }

  return NextResponse.json(totals)
}
