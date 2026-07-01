import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { parseBankPdfText } from '@/lib/bank-pdf-parser'
import { applyBankMatch } from '@/lib/bank-reconciliation'
import { writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'

// pdf-parse must be 1.1.1 — v2 breaks API
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse')

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

    const buffer = Buffer.from(await file.arrayBuffer())

    // Save file
    const uploadsDir = path.join(process.cwd(), 'uploads', 'banco')
    if (!existsSync(uploadsDir)) await mkdir(uploadsDir, { recursive: true })
    const fileName = `banco_${Date.now()}_${file.name}`
    const filePath = path.join(uploadsDir, fileName)
    await writeFile(filePath, buffer)

    // Extract text from PDF
    const pdfData = await pdfParse(buffer)
    const rawText: string = pdfData.text

    // Parse transactions
    const { transactions: parsed, summary } = parseBankPdfText(rawText)
    if (parsed.length === 0) {
      return NextResponse.json({
        success: false,
        error: 'No se pudieron extraer transacciones del PDF. Verifica el formato.',
        rawTextLength: rawText.length,
      }, { status: 422 })
    }

    // Save uploaded file record
    const uploadedFile = await prisma.uploadedFile.create({
      data: {
        originalName: file.name,
        storedPath: filePath,
        fileType: 'bank_pdf',
        source: 'manual_upload',
        status: 'processed',
        relatedEntityType: 'bank_transaction',
      },
    })

    // Get months present in parsed data
    const monthsPresent = [...new Set(parsed.map(t => t.month))].filter(Boolean)
    const yearsPresent = [...new Set(parsed.map(t => t.year))].filter(Boolean)
    const year = yearsPresent[0] ?? 2026

    // Idempotent: remove only auto-imported (not user-reconciled) rows for the
    // affected months/year, so re-importing the same PDF never duplicates.
    if (monthsPresent.length > 0) {
      await prisma.bankTransaction.deleteMany({
        where: { year, month: { in: monthsPresent }, status: { in: ['imported', 'needs_review', 'unmatched'] } },
      })
    }

    // Insert transactions
    let imported = 0
    let matched = 0
    for (const t of parsed) {
      if (!t.month || !t.amount || t.amount <= 0) continue
      const created = await prisma.bankTransaction.create({
        data: {
          date: t.date ?? new Date(t.year, t.month - 1, 1),
          month: t.month,
          year: t.year,
          description: t.description,
          counterparty: t.counterparty,
          amount: t.amount,
          direction: t.direction,
          balanceAfter: t.balanceAfter,
          sourceFileId: uploadedFile.id,
          rawText: t.rawText,
          category: t.category,
          subcategory: t.subcategory,
          status: t.status,
          matchedEntityType: null,
          matchedEntityId: null,
          confidence: t.direction === 'unknown' ? 0.4 : t.direction === 'transfer' ? 0.6 : 0.85,
        },
      })
      const match = await applyBankMatch(prisma, created)
      if (match) matched++
      imported++
    }

    return NextResponse.json({
      success: true,
      imported,
      matched,
      months: monthsPresent,
      year,
      fileId: uploadedFile.id,
      summary,
    })
  } catch (err) {
    console.error('Bank import error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
