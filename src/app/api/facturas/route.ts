import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { parseInvoicePDF } from '@/lib/pdf-parser'
import { writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const month = searchParams.get('month') ? parseInt(searchParams.get('month')!) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined
  const status = searchParams.get('status') ?? undefined
  const noDate = searchParams.get('noDate') === '1'
  const noClient = searchParams.get('noClient') === '1'
  const noAmount = searchParams.get('noAmount') === '1'
  const needsReview = searchParams.get('needsReview') === '1'
  const search = searchParams.get('search') ?? undefined

  const where: any = {}
  if (month) where.month = month
  if (year) where.year = year
  if (status) where.status = status
  if (noDate) where.month = null
  if (noClient) { where.clientId = null; where.detectedClientName = null }
  if (noAmount) where.baseAmount = null
  if (needsReview) where.needsPeriodReview = true
  if (search) {
    where.OR = [
      { invoiceNumber: { contains: search } },
      { detectedClientName: { contains: search } },
      { file: { originalName: { contains: search } } },
    ]
  }

  const invoices = await prisma.invoice.findMany({
    where,
    include: { client: true, file: true },
    orderBy: [{ year: 'desc' }, { month: 'desc' }, { date: 'desc' }, { createdAt: 'desc' }],
  })
  return NextResponse.json(invoices)
}

export async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type') ?? ''
  if (contentType.includes('multipart/form-data')) {
    return handleUpload(req)
  }
  // Manual invoice creation
  const body = await req.json()
  const invoice = await prisma.invoice.create({
    data: { ...body, source: 'manual' },
  })
  return NextResponse.json(invoice, { status: 201 })
}

async function handleUpload(req: NextRequest) {
  const formData = await req.formData()
  const files = formData.getAll('files') as File[]
  const source = (formData.get('source') as string) ?? 'manual_upload'
  const results: any[] = []

  const uploadsDir = path.join(process.cwd(), 'uploads', 'facturas')
  if (!existsSync(uploadsDir)) await mkdir(uploadsDir, { recursive: true })

  // Create import batch
  const batch = await prisma.importBatch.create({
    data: {
      batchType: 'invoices',
      source,
      totalFiles: files.length,
    },
  })

  let okCount = 0, pendingCount = 0, duplicateCount = 0, errorCount = 0

  for (const file of files) {
    try {
      const buffer = Buffer.from(await file.arrayBuffer())

      // Hash for duplicate detection
      const hashBuf = await crypto.subtle.digest('SHA-256', buffer)
      const hash = Buffer.from(hashBuf).toString('hex').slice(0, 32)

      // Check duplicate by file hash
      const existingFile = await prisma.uploadedFile.findFirst({ where: { hash } })
      if (existingFile) {
        const existingInvoice = await prisma.invoice.findFirst({ where: { fileId: existingFile.id } })
        duplicateCount++
        results.push({
          name: file.name,
          status: 'duplicate',
          message: 'Archivo ya importado',
          existingInvoiceId: existingInvoice?.id,
        })
        continue
      }

      // Save file
      const fileName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const filePath = path.join(uploadsDir, fileName)
      await writeFile(filePath, buffer)

      const uploadedFile = await prisma.uploadedFile.create({
        data: {
          originalName: file.name,
          storedPath: filePath,
          fileType: 'pdf',
          source,
          status: 'processed',
          hash,
          relatedEntityType: 'invoice',
        },
      })

      // Parse PDF
      const parsed = await parseInvoicePDF(buffer)

      // Duplicate detection by invoice number + year (content-level)
      let contentDuplicate = false
      if (parsed.invoiceNumber && parsed.year) {
        const existing = await prisma.invoice.findFirst({
          where: {
            invoiceNumber: parsed.invoiceNumber,
            year: parsed.year,
            status: { not: 'ignored' },
          },
        })
        if (existing) {
          contentDuplicate = true
        }
      }

      // Also check by client + date + amount
      if (!contentDuplicate && parsed.month && parsed.year && parsed.baseAmount && parsed.clientName) {
        const existing = await prisma.invoice.findFirst({
          where: {
            month: parsed.month,
            year: parsed.year,
            baseAmount: parsed.baseAmount,
            detectedClientName: parsed.clientName,
            status: { not: 'ignored' },
          },
        })
        if (existing) contentDuplicate = true
      }

      if (contentDuplicate) {
        await prisma.invoice.create({
          data: {
            fileId: uploadedFile.id,
            importBatchId: batch.id,
            detectedClientName: parsed.clientName,
            invoiceNumber: parsed.invoiceNumber,
            date: parsed.date ? new Date(parsed.date) : undefined,
            issueMonth: parsed.issueMonth,
            issueYear: parsed.issueYear,
            month: parsed.month ?? undefined,
            year: parsed.year ?? undefined,
            servicePeriodSource: parsed.servicePeriodSource,
            servicePeriodConfidence: parsed.servicePeriodConfidence,
            needsPeriodReview: parsed.needsPeriodReview ?? false,
            description: parsed.description,
            baseAmount: parsed.baseAmount,
            vatAmount: parsed.vatAmount,
            totalAmount: parsed.totalAmount,
            status: 'duplicate',
            confidence: parsed.confidence,
            source,
            parseError: parsed.parseError,
            notes: 'Posible duplicada — revisar manualmente',
          },
        })
        duplicateCount++
        results.push({ name: file.name, status: 'duplicate', message: 'Posible duplicada (mismo nº o cliente+fecha+importe)' })
        continue
      }

      // Try to match existing client
      let clientId: string | undefined
      if (parsed.clientName) {
        const normalizedName = parsed.clientName.trim().toUpperCase()
        const allClients = await prisma.client.findMany({
          where: { status: 'active' },
          include: { aliases: true },
        })
        const exactMatch = allClients.find(c =>
          c.displayName.toUpperCase() === normalizedName ||
          c.aliases.some(a => a.alias.toUpperCase() === normalizedName)
        )
        if (exactMatch) {
          clientId = exactMatch.id
        } else {
          // Create ReviewItem for new client
          await prisma.reviewItem.create({
            data: {
              type: 'new_client',
              title: `Nuevo cliente detectado: ${parsed.clientName}`,
              description: `Factura ${parsed.invoiceNumber ?? file.name}. Crea o asocia el cliente manualmente.`,
              status: 'pending',
            },
          })
        }
      }

      // Status: error if no date OR no amounts OR explicit parseError
      // pending: readable but needs validation
      let status: string
      if (!parsed.month || !parsed.year) {
        status = 'error'
      } else if (parsed.confidence >= 0.6) {
        status = 'pending'
      } else {
        status = 'error'
      }

      const invoice = await prisma.invoice.create({
        data: {
          fileId: uploadedFile.id,
          importBatchId: batch.id,
          detectedClientName: parsed.clientName,
          clientId,
          invoiceNumber: parsed.invoiceNumber,
          date: parsed.date ? new Date(parsed.date) : undefined,
          issueMonth: parsed.issueMonth,
          issueYear: parsed.issueYear,
          month: parsed.month ?? undefined,
          year: parsed.year ?? undefined,
          servicePeriodSource: parsed.servicePeriodSource,
          servicePeriodConfidence: parsed.servicePeriodConfidence,
          needsPeriodReview: parsed.needsPeriodReview ?? false,
          description: parsed.description,
          baseAmount: parsed.baseAmount,
          vatAmount: parsed.vatAmount,
          totalAmount: parsed.totalAmount,
          status,
          confidence: parsed.confidence,
          source,
          parseError: parsed.parseError,
          notes: !parsed.month
            ? 'Sin fecha detectada — asignar mes manualmente'
            : parsed.confidence < 0.4
            ? 'Lectura automática incompleta — revisar'
            : undefined,
        },
      })

      if (status === 'pending') {
        pendingCount++
        await prisma.reviewItem.create({
          data: {
            type: 'invoice_pending',
            title: `Factura ${parsed.invoiceNumber ?? file.name} pendiente`,
            description: `${parsed.clientName ?? 'Cliente desconocido'} · ${parsed.month ? `${parsed.month}/${parsed.year}` : 'Sin fecha'} · Confianza ${Math.round(parsed.confidence * 100)}%`,
            status: 'pending',
            relatedEntityType: 'invoice',
            relatedEntityId: invoice.id,
          },
        })
      } else {
        errorCount++
      }

      if (status !== 'error') okCount++
      results.push({
        name: file.name,
        status: status === 'error' ? 'error' : 'ok',
        invoice: { id: invoice.id, invoiceNumber: invoice.invoiceNumber, month: invoice.month, year: invoice.year },
        confidence: parsed.confidence,
        parseError: parsed.parseError,
      })
    } catch (err) {
      errorCount++
      results.push({ name: file.name, status: 'error', message: String(err) })
    }
  }

  // Update batch stats
  await prisma.importBatch.update({
    where: { id: batch.id },
    data: { okCount, pendingCount, duplicateCount, errorCount },
  })

  return NextResponse.json({ results, batchId: batch.id, stats: { okCount, pendingCount, duplicateCount, errorCount } })
}
