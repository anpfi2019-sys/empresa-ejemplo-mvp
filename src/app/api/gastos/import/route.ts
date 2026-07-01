import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { parseContabilidadExcel, parseNominasSheet, parseHorasSheet } from '@/lib/excel-parser'
import { writeFile, mkdir } from 'fs/promises'
import { existsSync } from 'fs'
import path from 'path'

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

    const buffer = Buffer.from(await file.arrayBuffer())

    // Save file
    const uploadsDir = path.join(process.cwd(), 'uploads')
    if (!existsSync(uploadsDir)) await mkdir(uploadsDir, { recursive: true })
    const fileName = `excel_${Date.now()}_${file.name}`
    const filePath = path.join(uploadsDir, fileName)
    await writeFile(filePath, buffer)

    // Parse expenses
    const { expenses, year, months } = parseContabilidadExcel(buffer)

    // Save uploaded file record
    const uploadedFile = await prisma.uploadedFile.create({
      data: {
        originalName: file.name,
        storedPath: filePath,
        fileType: 'excel',
        source: 'excel_import',
        status: 'processed',
        relatedEntityType: 'expense',
      },
    })

    // Create import batch
    const batch = await prisma.importBatch.create({
      data: {
        fileId: uploadedFile.id,
        batchType: 'excel',
        year,
        notes: `Import from ${file.name}`,
      },
    })

    // Remove previous imported expenses for same year/months and replace
    if (months.length > 0) {
      await prisma.expense.deleteMany({ where: { year, month: { in: months } } })
    }

    // Insert new expenses
    if (expenses.length > 0) {
      await prisma.expense.createMany({
        data: expenses.map(e => ({ ...e, importBatchId: batch.id })),
      })
    }

    // Auto-apply VAT rules to newly imported expenses
    let vatApplied = 0
    const vatRules = await prisma.vatRule.findMany()
    if (vatRules.length > 0) {
      const newExpenses = await prisma.expense.findMany({ where: { importBatchId: batch.id } })
      for (const exp of newExpenses) {
        const concept = exp.concept.toUpperCase()
        const rule = vatRules.find(r => concept.includes(r.concept.toUpperCase()) || r.concept.toUpperCase().includes(concept))
        if (!rule) continue

        let vatAmount: number | null = null
        let netAmount: number | null = null
        if (rule.vatTreatment === 'includes_vat') {
          const rate = rule.vatRate ?? 21
          netAmount = Math.round(exp.amount / (1 + rate / 100) * 100) / 100
          vatAmount = Math.round((exp.amount - netAmount) * 100) / 100
        } else {
          vatAmount = 0
          netAmount = exp.amount
        }

        await prisma.expense.update({
          where: { id: exp.id },
          data: {
            vatTreatment: rule.vatTreatment,
            vatRate: rule.vatRate,
            vatDeductible: rule.vatDeductible,
            vatAmount,
            netAmount,
          },
        })
        vatApplied++
      }
    }

    // Import worker hours from NOMINAS sheets (NOMINAS ENERO, NOMINAS FEBRERO, ...)
    let hoursImported = 0
    const NOMINAS_SHEETS = [
      { sheet: 'NOMINAS ENERO', month: 1 },
      { sheet: 'NOMINAS FEBRERO', month: 2 },
      { sheet: 'NOMINAS MARZO', month: 3 },
      { sheet: 'NOMINAS ABRIL', month: 4 },
      { sheet: 'NOMINAS MAYO', month: 5 },
      { sheet: 'NOMINAS JUNIO', month: 6 },
    ]

    // Load all workers with their aliases for name matching
    const allWorkers = await prisma.worker.findMany({ include: { aliases: true } })

    function findWorkerByName(name: string) {
      const upper = name.toUpperCase()
      return allWorkers.find(w =>
        w.name.toUpperCase() === upper ||
        w.aliases.some(a => a.alias.toUpperCase() === upper) ||
        upper.includes(w.name.toUpperCase()) ||
        w.name.toUpperCase().includes(upper)
      ) ?? null
    }

    for (const { sheet, month } of NOMINAS_SHEETS) {
      if (!months.includes(month)) continue
      const nominasRows = parseNominasSheet(buffer, sheet)
      if (nominasRows.length === 0) continue

      // Delete previous excel_hours entries for this month/year
      await prisma.hoursLog.deleteMany({
        where: { year, month, sourceType: 'excel_hours' },
      })

      for (const row of nominasRows) {
        const worker = findWorkerByName(row.workerName)
        await prisma.hoursLog.create({
          data: {
            workerId: worker?.id ?? null,
            detectedWorkerName: row.workerName,
            month,
            year,
            totalHours: row.monthlyHours,
            weeklyHours: row.monthlyHours / 4.2,
            sourceFile: file.name,
            sourceType: 'excel_hours',
            status: 'validated',
            confidence: 0.95,
            notes: `Cost: ${row.totalCompanyCost}€ (${row.costPerHour.toFixed(2)}€/h). Importado de ${sheet}.`,
          },
        })
        hoursImported++
      }
    }

    // Import WorkAssignment from HORAS sheets (HORAS ENERO, ...)
    let assignmentsImported = 0
    const HORAS_SHEETS = [
      { sheet: 'HORAS ENERO', month: 1 },
      { sheet: 'HORAS FEBRERO', month: 2 },
      { sheet: 'HORAS MARZO', month: 3 },
      { sheet: 'HORAS ABRIL', month: 4 },
      { sheet: 'HORAS MAYO', month: 5 },
      { sheet: 'HORAS JUNIO', month: 6 },
    ]

    // Load all clients with their aliases
    const allClients = await prisma.client.findMany({ include: { aliases: true } })

    function findClientByName(name: string) {
      const upper = name.toUpperCase().trim()
      return allClients.find(c =>
        c.displayName.toUpperCase() === upper ||
        (c.legalName ?? '').toUpperCase() === upper ||
        c.aliases.some(a => a.alias.toUpperCase() === upper) ||
        upper.includes(c.displayName.toUpperCase()) ||
        c.displayName.toUpperCase().includes(upper)
      ) ?? null
    }

    for (const { sheet, month } of HORAS_SHEETS) {
      if (!months.includes(month)) continue
      const { assignments } = parseHorasSheet(buffer, sheet)
      if (assignments.length === 0) continue

      // Delete existing WorkAssignment for this month/year
      await prisma.workAssignment.deleteMany({ where: { year, month } })

      for (const asgn of assignments) {
        const client = findClientByName(asgn.clientName)
        const worker = findWorkerByName(asgn.workerName)
        if (!client || !worker) continue

        try {
          await prisma.workAssignment.upsert({
            where: { clientId_workerId_month_year: { clientId: client.id, workerId: worker.id, month, year } },
            create: {
              clientId: client.id,
              workerId: worker.id,
              month,
              year,
              hours: asgn.monthlyHours,
              weeklyHours: asgn.weeklyHours,
              notes: `Excel ${sheet}: ${asgn.baseAmount}€ (${asgn.incomePerHour.toFixed(2)}€/h)`,
            },
            update: {
              hours: asgn.monthlyHours,
              weeklyHours: asgn.weeklyHours,
              notes: `Excel ${sheet}: ${asgn.baseAmount}€ (${asgn.incomePerHour.toFixed(2)}€/h)`,
            },
          })
          assignmentsImported++
        } catch {
          // Skip if upsert fails (e.g., missing client/worker)
        }
      }
    }

    return NextResponse.json({
      success: true,
      year,
      months,
      expensesCount: expenses.length,
      vatApplied,
      hoursImported,
      assignmentsImported,
      batchId: batch.id,
    })
  } catch (err) {
    console.error('Excel import error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
