import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { parseInvoicePDF } from '@/lib/pdf-parser'
import { readdir, readFile } from 'fs/promises'
import { existsSync } from 'fs'
import { createHash } from 'crypto'
import path from 'path'

// POST /api/facturas/reconcile
// Scans uploads/facturas/ for PDFs that have no DB record and creates them.
// Returns: { total, alreadyInDb, created, errors, details }
export async function POST(_req: NextRequest) {
  const uploadsDir = path.join(process.cwd(), 'uploads', 'facturas')

  if (!existsSync(uploadsDir)) {
    return NextResponse.json({ error: 'uploads/facturas directory not found' }, { status: 404 })
  }

  let files: string[]
  try {
    files = (await readdir(uploadsDir)).filter(f => f.toLowerCase().endsWith('.pdf'))
  } catch (err) {
    return NextResponse.json({ error: `Cannot read directory: ${String(err)}` }, { status: 500 })
  }

  const results = {
    total: files.length,
    alreadyInDb: 0,
    created: 0,
    errors: 0,
    details: [] as any[],
  }

  // Index existing UploadedFile records by storedPath and hash
  const existingFiles = await prisma.uploadedFile.findMany({
    where: { fileType: 'pdf' },
    select: { id: true, storedPath: true, hash: true },
  })
  const existingByPath = new Map(existingFiles.map(f => [f.storedPath, f.id]))
  const existingByHash = new Map(existingFiles.filter(f => f.hash).map(f => [f.hash!, f.id]))

  // Index existing Invoice records by fileId (to detect orphaned UploadedFiles)
  const existingInvoices = await prisma.invoice.findMany({
    where: { fileId: { not: null } },
    select: { fileId: true },
  })
  const invoiceByFileId = new Set(existingInvoices.map(i => i.fileId!))

  // Pre-fetch all active clients (for client matching)
  const allClients = await prisma.client.findMany({
    where: { status: 'active' },
    include: { aliases: true },
  })

  for (const fileName of files) {
    const filePath = path.join(uploadsDir, fileName)

    // Already tracked by path — but also check if Invoice record exists
    if (existingByPath.has(filePath)) {
      const fileId = existingByPath.get(filePath)!
      if (invoiceByFileId.has(fileId)) {
        results.alreadyInDb++
        continue
      }
      // UploadedFile exists but no Invoice — create Invoice for it
      try {
        const buffer = await readFile(filePath)
        const parsed = await parseInvoicePDF(buffer)
        let clientId: string | undefined
        if (parsed.clientName) {
          const norm = parsed.clientName.trim().toUpperCase()
          const match = allClients.find(c =>
            c.displayName.toUpperCase() === norm ||
            c.aliases.some(a => a.alias.toUpperCase() === norm)
          )
          if (match) clientId = match.id
        }
        const status = (!parsed.month || !parsed.year) ? 'error'
          : parsed.confidence >= 0.6 ? 'pending' : 'error'
        await prisma.invoice.create({
          data: {
            fileId,
            detectedClientName: parsed.clientName,
            clientId,
            invoiceNumber: parsed.invoiceNumber,
            date: parsed.date ? new Date(parsed.date) : undefined,
            issueMonth: parsed.issueMonth, issueYear: parsed.issueYear,
            month: parsed.month, year: parsed.year,
            servicePeriodSource: parsed.servicePeriodSource,
            servicePeriodConfidence: parsed.servicePeriodConfidence,
            needsPeriodReview: parsed.needsPeriodReview ?? false,
            description: parsed.description,
            baseAmount: parsed.baseAmount, vatAmount: parsed.vatAmount, totalAmount: parsed.totalAmount,
            status, confidence: parsed.confidence, source: 'pdf_upload',
            parseError: parsed.parseError,
          },
        })
        results.created++
        results.details.push({ file: fileName, invoiceNumber: parsed.invoiceNumber, serviceMonth: parsed.month, serviceYear: parsed.year, status, note: 'orphaned_file_linked' })
      } catch (err) {
        results.errors++
        results.details.push({ file: fileName, error: String(err) })
      }
      continue
    }

    let buffer: Buffer
    try {
      buffer = await readFile(filePath)
    } catch (err) {
      results.errors++
      results.details.push({ file: fileName, error: `Cannot read file: ${String(err)}` })
      continue
    }

    // Already tracked by hash?
    const hash = createHash('sha256').update(buffer).digest('hex').slice(0, 32)
    if (existingByHash.has(hash)) {
      results.alreadyInDb++
      continue
    }

    try {
      // Register the file
      const uploadedFile = await prisma.uploadedFile.create({
        data: {
          originalName: fileName,
          storedPath: filePath,
          fileType: 'pdf',
          source: 'manual_upload',
          status: 'processed',
          hash,
          relatedEntityType: 'invoice',
        },
      })

      // Parse the PDF (includes service period detection)
      const parsed = await parseInvoicePDF(buffer)

      // Try to match existing client
      let clientId: string | undefined
      if (parsed.clientName) {
        const norm = parsed.clientName.trim().toUpperCase()
        const match = allClients.find(c =>
          c.displayName.toUpperCase() === norm ||
          c.aliases.some(a => a.alias.toUpperCase() === norm)
        )
        if (match) clientId = match.id
      }

      const status = (!parsed.month || !parsed.year)
        ? 'error'
        : parsed.confidence >= 0.6
        ? 'pending'
        : 'error'

      await prisma.invoice.create({
        data: {
          fileId: uploadedFile.id,
          detectedClientName: parsed.clientName,
          clientId,
          invoiceNumber: parsed.invoiceNumber,
          date: parsed.date ? new Date(parsed.date) : undefined,
          issueMonth: parsed.issueMonth,
          issueYear: parsed.issueYear,
          month: parsed.month,
          year: parsed.year,
          servicePeriodSource: parsed.servicePeriodSource,
          servicePeriodConfidence: parsed.servicePeriodConfidence,
          needsPeriodReview: parsed.needsPeriodReview ?? false,
          description: parsed.description,
          baseAmount: parsed.baseAmount,
          vatAmount: parsed.vatAmount,
          totalAmount: parsed.totalAmount,
          status,
          confidence: parsed.confidence,
          source: 'pdf_upload',
          parseError: parsed.parseError,
          notes: !parsed.month ? 'Sin fecha — asignar mes manualmente' : undefined,
        },
      })

      results.created++
      results.details.push({
        file: fileName,
        invoiceNumber: parsed.invoiceNumber,
        issueMonth: parsed.issueMonth,
        serviceMonth: parsed.month,
        serviceYear: parsed.year,
        source: parsed.servicePeriodSource,
        status,
        confidence: Math.round((parsed.confidence ?? 0) * 100),
      })
    } catch (err) {
      results.errors++
      results.details.push({ file: fileName, error: String(err) })
    }
  }

  return NextResponse.json(results)
}
