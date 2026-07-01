import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { dedupeHoursLogs } from '@/lib/hours'

const MONTH_NAMES = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

// Real-time "current month" from the server (not hardcoded)
function getTodayMonthYear() {
  const d = new Date()
  return { currentMonth: d.getMonth() + 1, currentYear: d.getFullYear() }
}

type IssueLevel = 'info' | 'warning' | 'error'
interface Issue { level: IssueLevel; category: string; msg: string; action?: string; actionLabel?: string }

async function auditMonth(month: number, year: number, currentMonth: number, currentYear: number, demoMode: boolean) {
  const issues: Issue[] = []

  // Is this the current month or a future month?
  const isCurrentMonth = !demoMode && month === currentMonth && year === currentYear
  const isFutureMonth = !demoMode && (year > currentYear || (year === currentYear && month > currentMonth))
  const isMesEnCurso = isCurrentMonth || isFutureMonth

  // ── Workers ──────────────────────────────────────────────────────
  const allWorkers = await prisma.worker.findMany({ where: { status: 'active' } })
  const operativeWorkers = allWorkers.filter(
    w => w.workerType !== 'admin_direction' && w.includeInHoursRatios !== false
  )

  // ── Facturas ─────────────────────────────────────────────────────
  const invoices = await prisma.invoice.findMany({
    where: { month, year },
    include: { client: true },
  })
  const validated   = invoices.filter(i => i.status === 'validated')
  const pending     = invoices.filter(i => i.status === 'pending')
  const dups        = invoices.filter(i => i.status === 'duplicate')
  const errors      = invoices.filter(i => i.status === 'error')
  const clearPending = pending.filter(
    i => (i.confidence ?? 0) >= 0.7 && !i.needsPeriodReview && i.clientId && i.baseAmount && i.baseAmount > 0
  )

  const incomeVal     = validated.reduce((s, i) => s + (i.baseAmount ?? 0), 0)
  const incomePend    = clearPending.reduce((s, i) => s + (i.baseAmount ?? 0), 0)
  const vatVal        = validated.reduce((s, i) => s + (i.vatAmount ?? 0), 0)
  const incomeWithVat = validated.reduce((s, i) => s + (i.totalAmount ?? 0), 0)
  const hasInvoices   = invoices.length > 0

  if (!isMesEnCurso) {
    if (clearPending.length > 0) {
      issues.push({
        level: 'warning', category: 'facturas',
        msg: `${clearPending.length} facturas legibles pendientes (${incomePend.toFixed(2)} €)`,
        action: 'validate_clear', actionLabel: 'Validar facturas legibles',
      })
    }
    if (errors.length > 0) {
      issues.push({
        level: 'error', category: 'facturas',
        msg: `${errors.length} facturas con error de lectura — revisar manualmente`,
        action: 'go_facturas', actionLabel: 'Ir a facturas',
      })
    }
    if (pending.length > clearPending.length) {
      issues.push({
        level: 'warning', category: 'facturas',
        msg: `${pending.length - clearPending.length} facturas con datos incompletos`,
        action: 'go_facturas', actionLabel: 'Revisar facturas',
      })
    }
  }
  if (dups.length > 0 && !isMesEnCurso) {
    issues.push({
      level: 'info', category: 'facturas',
      msg: `${dups.length} duplicadas marcadas`,
      action: 'go_facturas', actionLabel: 'Revisar duplicadas',
    })
  }

  // ── Gastos ───────────────────────────────────────────────────────
  const expenses = await prisma.expense.findMany({ where: { month, year } })
  const expPersonnel  = expenses.filter(e => e.category === 'personnel').reduce((s, e) => s + e.amount, 0)
  const expFixed      = expenses.filter(e => e.category === 'fixed').reduce((s, e) => s + e.amount, 0)
  const expVariable   = expenses.filter(e => e.category === 'variable').reduce((s, e) => s + e.amount, 0)
  const expTaxes      = expenses.filter(e => e.category === 'taxes').reduce((s, e) => s + e.amount, 0)
  const expOp         = expFixed + expVariable
  const vatDeductible = expenses.filter(e => e.vatDeductible === true).reduce((s, e) => s + (e.vatAmount ?? 0), 0)
  const unknownVat    = expenses.filter(e => e.vatTreatment === 'unknown')
  const hasExpenses   = expenses.length > 0

  if (!isMesEnCurso) {
    if (!hasExpenses && hasInvoices) {
      issues.push({
        level: 'warning', category: 'gastos',
        msg: 'Sin gastos importados — subir Excel de contabilidad',
        action: 'go_gastos', actionLabel: 'Ir a gastos',
      })
    }
    if (unknownVat.length > 0) {
      issues.push({
        level: 'warning', category: 'iva',
        msg: `${unknownVat.length} gastos con IVA sin clasificar: ${unknownVat.map(e => e.concept).join(', ')}`,
        action: 'go_configuracion', actionLabel: 'Clasificar en configuración',
      })
    }
  }

  // ── Banco ─────────────────────────────────────────────────────
  const bankTxns = await prisma.bankTransaction.findMany({
    where: { month, year, status: { not: 'ignored' } },
  })
  // Traspasos internos NO son ni cobro ni salida — se excluyen del flujo bancario.
  // Un movimiento es traspaso por categoría O por dirección (evita fugas si se desincronizan).
  const isTransfer = (t: { category: string | null; direction: string }) => t.category === 'transfer' || t.direction === 'transfer'
  const bankIncome  = bankTxns.filter(t => t.direction === 'income'  && !isTransfer(t)).reduce((s, t) => s + t.amount, 0)
  const bankExpense = bankTxns.filter(t => t.direction === 'expense' && !isTransfer(t)).reduce((s, t) => s + t.amount, 0)
  const bankTransfers = bankTxns.filter(isTransfer).reduce((s, t) => s + t.amount, 0)
  const bankUnknown = bankTxns.filter(t => t.direction === 'unknown').length
  const hasBankData = bankTxns.length > 0

  // Workers confirmed paid in bank (payroll subcategory)
  const workersPaidInBank = new Set<string>()
  for (const t of bankTxns) {
    if (t.subcategory === 'payroll' && t.counterparty) {
      workersPaidInBank.add(t.counterparty.toUpperCase())
    }
  }

  // ── Nóminas / Coste empresa ───────────────────────────────────
  const payrolls = await prisma.payroll.findMany({
    where: { month, year, status: { notIn: ['ignored', 'error', 'duplicate'] } },
    include: { worker: true },
  })
  const validatedPayrolls    = payrolls.filter(p => p.status === 'validated')
  const pendingPayrolls      = payrolls.filter(p => p.status === 'pending')
  const inconsistentPayrolls = payrolls.filter(p => p.inconsistentPeriod)
  const payrollsWithCost     = payrolls.filter(p => (p.totalCompanyCost ?? 0) > 0)
  const payrollsNoCost       = payrolls.filter(p => !p.totalCompanyCost || p.totalCompanyCost === 0)
  const costByPayrolls       = payrolls.reduce((s, p) => s + (p.totalCompanyCost ?? 0), 0)

  const workerIdsWithPayroll = new Set(payrolls.map(p => p.workerId).filter(Boolean))
  const workersNoPayroll = allWorkers.filter(w => !workerIdsWithPayroll.has(w.id))

  // Split workersNoPayroll into "confirmed by bank" vs truly missing
  const workersNoPdBankConfirmed = workersNoPayroll.filter(w =>
    [...workersPaidInBank].some(bankName => bankName.includes(w.name.toUpperCase()) || w.name.toUpperCase().includes(bankName))
  )
  const workersNoPdTrulyMissing = workersNoPayroll.filter(w =>
    !workersNoPdBankConfirmed.includes(w)
  )

  const costDiff    = Math.abs(expPersonnel - costByPayrolls)
  const costDiffPct = expPersonnel > 0 ? costDiff / expPersonnel : 0

  if (!isMesEnCurso) {
    if (inconsistentPayrolls.length > 0) {
      issues.push({
        level: 'error', category: 'nominas',
        msg: `Documentos inconsistentes: ${inconsistentPayrolls.map(p => `${p.worker?.name ?? '?'} (${p.notes ?? 'período incorrecto'})`).join('; ')}`,
        action: 'go_nominas', actionLabel: 'Ver nóminas',
      })
    }
    if (workersNoPdBankConfirmed.length > 0) {
      issues.push({
        level: 'info', category: 'nominas',
        msg: `Pago confirmado por banco (sin PDF subido): ${workersNoPdBankConfirmed.map(w => w.name).join(', ')}`,
        action: 'go_nominas', actionLabel: 'Subir PDF si disponible',
      })
    }
    if (workersNoPdTrulyMissing.length > 0) {
      issues.push({
        level: 'warning', category: 'nominas',
        msg: `Sin nómina registrada: ${workersNoPdTrulyMissing.map(w => w.name).join(', ')}`,
        action: 'go_nominas', actionLabel: 'Gestionar nóminas',
      })
    }
    if (payrollsNoCost.length > 0) {
      issues.push({
        level: 'error', category: 'nominas',
        msg: `Coste empresa 0 en ${payrollsNoCost.length} nóminas: ${payrollsNoCost.map(p => p.worker?.name ?? '?').join(', ')}`,
        action: 'go_nominas', actionLabel: 'Revisar nóminas',
      })
    }
    if (pendingPayrolls.length > 0 && validatedPayrolls.length === 0 && payrolls.length > 0) {
      issues.push({
        level: 'warning', category: 'nominas',
        msg: `${pendingPayrolls.length} nóminas pendientes de validar`,
        action: 'go_nominas', actionLabel: 'Validar nóminas',
      })
    }
    if (expPersonnel > 0 && costByPayrolls > 0 && costDiffPct > 0.05) {
      issues.push({
        level: 'info', category: 'nominas',
        msg: `Diferencia coste Excel (${expPersonnel.toFixed(0)} €) vs nóminas (${costByPayrolls.toFixed(0)} €): ${costDiff.toFixed(0)} €`,
      })
    }
  }

  // ── Horas ────────────────────────────────────────────────────
  const hoursLogsRaw = await prisma.hoursLog.findMany({
    where: { month, year, status: { not: 'ignored' } },
    include: { worker: true },
  })
  const hoursLogs = dedupeHoursLogs(hoursLogsRaw) // one record per worker/month — no over-counting
  const totalHours        = hoursLogs.reduce((s, h) => s + (h.totalHours ?? 0), 0)
  const inconsistentHours = hoursLogs.filter(h => h.inconsistentPeriod)
  const workerIdsWithHours= new Set(hoursLogs.filter(h => h.workerId).map(h => h.workerId!))

  // WorkAssignment = reparto por cliente. NO es lo mismo que el total de HoursLog.
  // La diferencia (horas no asignadas a cliente) es informativa, no un error.
  const assignments = await prisma.workAssignment.findMany({ where: { month, year, status: { not: 'rejected' } } })
  const assignmentHours = assignments.reduce((s, a) => s + (a.hours ?? 0), 0)

  const operativeNoHours = operativeWorkers.filter(w => !workerIdsWithHours.has(w.id))

  if (!isMesEnCurso) {
    if (inconsistentHours.length > 0) {
      issues.push({
        level: 'error', category: 'horas',
        msg: `Horas inconsistentes: ${inconsistentHours.map(h => `${h.worker?.name ?? '?'}`).join('; ')}`,
        action: 'go_revision', actionLabel: 'Ver revisión',
      })
    }
    if (operativeNoHours.length > 0) {
      issues.push({
        level: 'warning', category: 'horas',
        msg: `Sin horas: ${operativeNoHours.map(w => w.name).join(', ')}`,
        action: 'go_horas', actionLabel: 'Gestionar horas',
      })
    }
  }

  // ── IVA balance ────────────────────────────────────────────
  const ivaLiquidar  = vatVal - vatDeductible
  const taxPayments  = expenses.filter(e => e.vatTreatment === 'tax_payment').reduce((s, e) => s + e.amount, 0)

  // ── Estado global ─────────────────────────────────────────
  const hasData = hasInvoices || hasExpenses || payrolls.length > 0 || hoursLogs.length > 0 || hasBankData

  const errorIssues = issues.filter(i => i.level === 'error')
  const warnIssues  = issues.filter(i => i.level === 'warning')

  let status: string
  if (isMesEnCurso) {
    status = 'mes_en_curso'
  } else if (!hasData) {
    status = 'no_data'
  } else if (errorIssues.length > 0) {
    // Only truly contradicting data = inconsistent (error level)
    // payrollsNoCost when ALL payrolls have no cost = uncalculable
    if (payrollsNoCost.length > 0 && payrollsNoCost.length === payrolls.length && payrolls.length > 0) {
      status = 'uncalculable'
    } else {
      status = 'inconsistent'
    }
  } else if (warnIssues.length > 2) {
    status = 'pending_review'
  } else if (warnIssues.length > 0 || clearPending.length > 0) {
    status = 'nearly_complete'
  } else {
    status = 'complete'
  }

  // Confidence per section
  const confidenceFacturas = isMesEnCurso ? 'en_curso'
    : errors.length > 0 ? 'error'
    : clearPending.length > 0 ? 'pending'
    : pending.length > 0 ? 'pending'
    : validated.length > 0 ? 'confirmed' : 'no_data'

  const confidenceGastos = isMesEnCurso ? 'en_curso'
    : !hasExpenses ? 'no_data'
    : unknownVat.length > 0 ? 'pending' : 'confirmed'

  const confidenceNominas = isMesEnCurso ? 'en_curso'
    : inconsistentPayrolls.length > 0 ? 'error'
    : payrollsNoCost.length > 0 ? 'error'
    : payrolls.length === 0 ? (workersNoPdBankConfirmed.length > 0 ? 'bank_confirmed' : 'no_data')
    : pendingPayrolls.length > 0 ? 'pending' : 'confirmed'

  const confidenceHoras = isMesEnCurso ? 'en_curso'
    : inconsistentHours.length > 0 ? 'error'
    : operativeNoHours.length > 0 ? 'pending'
    : hoursLogs.length === 0 ? 'no_data' : 'confirmed'

  const confidenceBanco = isMesEnCurso ? 'en_curso'
    : !hasBankData ? 'no_data'
    : bankUnknown > 0 ? 'pending' : 'confirmed'

  return {
    month,
    monthName: MONTH_NAMES[month],
    hasData,
    isMesEnCurso,
    status,
    income: {
      validated: incomeVal,
      pendingClear: incomePend,
      detected: incomeVal + incomePend,
      vatRepercutido: vatVal,
      withVat: incomeWithVat,
      countValidated: validated.length,
      countPending: pending.length,
      countClear: clearPending.length,
      countError: errors.length,
      countDuplicate: dups.length,
      confidence: confidenceFacturas,
    },
    expenses: {
      personnel: expPersonnel,
      operational: expOp,
      taxes: expTaxes,
      total: expPersonnel + expOp + expTaxes,
      vatDeductible,
      unknownVatCount: unknownVat.length,
      imported: hasExpenses,
      confidence: confidenceGastos,
    },
    banco: {
      income: bankIncome,
      expense: bankExpense,
      transfers: bankTransfers,
      unknown: bankUnknown,
      transactions: bankTxns.length,
      hasData: hasBankData,
      confidence: confidenceBanco,
    },
    nominas: {
      count: payrolls.length,
      validated: validatedPayrolls.length,
      pending: pendingPayrolls.length,
      withCost: payrollsWithCost.length,
      withoutCost: payrollsNoCost.length,
      inconsistent: inconsistentPayrolls.length,
      costTotal: costByPayrolls,
      costDiffVsExcel: costDiff,
      costDiffPct,
      bankConfirmedWorkers: workersNoPdBankConfirmed.map(w => w.name),
      confidence: confidenceNominas,
    },
    horas: {
      total: totalHours,
      assignmentHours: Math.round(assignmentHours * 10) / 10,
      assignmentDiff: Math.round((totalHours - assignmentHours) * 10) / 10,
      workerCount: workerIdsWithHours.size,
      missingWorkers: operativeNoHours.map(w => w.name),
      inconsistentCount: inconsistentHours.length,
      confidence: confidenceHoras,
    },
    iva: {
      repercutido: vatVal,
      soportado: vatDeductible,
      liquidar: ivaLiquidar,
      taxPayments,
    },
    issues,
    actions: [
      ...(clearPending.length > 0 && !isMesEnCurso ? [{
        id: 'validate_clear',
        label: `Validar ${clearPending.length} facturas legibles`,
        href: null,
        api: { method: 'PATCH', url: '/api/facturas/bulk', body: { action: 'validate_clear', month, year } },
      }] : []),
      ...(pendingPayrolls.length > 0 && !isMesEnCurso ? [{
        id: 'go_nominas', label: 'Ver nóminas pendientes', href: '/nominas', api: null,
      }] : []),
      ...(!hasExpenses && hasInvoices && !isMesEnCurso ? [{
        id: 'go_gastos', label: 'Importar gastos del mes', href: '/gastos', api: null,
      }] : []),
      ...(unknownVat.length > 0 && !isMesEnCurso ? [{
        id: 'classify_vat', label: `Clasificar ${unknownVat.length} IVA`, href: '/configuracion', api: null,
      }] : []),
    ],
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const year = parseInt(searchParams.get('year') || String(new Date().getFullYear()))
  const { currentMonth, currentYear } = getTodayMonthYear()
  const demoMode = (await prisma.appSetting.findUnique({ where: { key: 'demo_mode' } }))?.value === 'true'

  const months = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  const results = await Promise.all(months.map(m => auditMonth(m, year, currentMonth, currentYear, demoMode)))

  // Only show months with data + current month (not future months without data)
  const visible = results.filter(r => r.hasData || r.isMesEnCurso)

  const withData = results.filter(r => r.hasData)
  const totalIncome       = withData.reduce((s, r) => s + r.income.validated, 0)
  const totalDetected     = withData.reduce((s, r) => s + r.income.detected, 0)
  const totalCostExcel    = withData.reduce((s, r) => s + r.expenses.personnel, 0)
  const totalCostPayrolls = withData.reduce((s, r) => s + r.nominas.costTotal, 0)
  const totalHours        = withData.reduce((s, r) => s + r.horas.total, 0)
  const totalVatRep       = withData.reduce((s, r) => s + r.iva.repercutido, 0)
  const totalVatSop       = withData.reduce((s, r) => s + r.iva.soportado, 0)
  const totalBankIncome   = withData.reduce((s, r) => s + r.banco.income, 0)
  const totalBankExpense  = withData.reduce((s, r) => s + r.banco.expense, 0)
  const totalBankTransfers = withData.reduce((s, r) => s + (r.banco.transfers ?? 0), 0)

  const completeCnt  = withData.filter(r => r.status === 'complete').length
  const nearlyCnt    = withData.filter(r => r.status === 'nearly_complete').length
  const pendingCnt   = withData.filter(r => r.status === 'pending_review').length
  const errorCnt     = withData.filter(r => ['inconsistent', 'uncalculable'].includes(r.status)).length

  return NextResponse.json({
    year,
    currentMonth,
    currentYear,
    months: visible,
    summary: {
      totalMonthsWithData: withData.length,
      complete: completeCnt,
      nearlyComplete: nearlyCnt,
      pendingReview: pendingCnt,
      inconsistentOrError: errorCnt,
      totalIncome,
      totalDetected,
      totalCostExcel,
      totalCostPayrolls,
      totalHours,
      totalVatRepercutido: totalVatRep,
      totalVatSoportado: totalVatSop,
      totalBankIncome,
      totalBankExpense,
      totalBankTransfers,
    },
  })
}
