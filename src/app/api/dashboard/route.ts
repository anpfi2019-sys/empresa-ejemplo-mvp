import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { dedupeHoursLogs, sumHours } from '@/lib/hours'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const mode = searchParams.get('mode') ?? 'monthly'
  const month = parseInt(searchParams.get('month') || String(new Date().getMonth() + 1))
  const year = parseInt(searchParams.get('year') || String(new Date().getFullYear()))

  if (mode === 'annual') {
    return buildAnnualResponse(year)
  }

  // Invoices for period — only by their real invoice date/month, not upload date
  const invoices = await prisma.invoice.findMany({
    where: { month, year, status: { not: 'ignored' } },
    include: { client: true },
  })

  const validatedInvoices = invoices.filter(i => i.status === 'validated')
  const pendingInvoices = invoices.filter(i => i.status === 'pending')
  const incomeWithoutVat = validatedInvoices.reduce((s, i) => s + (i.baseAmount ?? 0), 0)
  const incomeWithoutVatPending = pendingInvoices.reduce((s, i) => s + (i.baseAmount ?? 0), 0)
  const vatAmount = validatedInvoices.reduce((s, i) => s + (i.vatAmount ?? 0), 0)
  const incomeWithVat = validatedInvoices.reduce((s, i) => s + (i.totalAmount ?? 0), 0)

  // Expenses for period — separated by category
  const expenses = await prisma.expense.findMany({ where: { month, year } })
  const personnelCost = expenses.filter(e => e.category === 'personnel').reduce((s, e) => s + e.amount, 0)
  const fixedExpenses = expenses.filter(e => e.category === 'fixed').reduce((s, e) => s + e.amount, 0)
  const variableExpenses = expenses.filter(e => e.category === 'variable').reduce((s, e) => s + e.amount, 0)
  const taxes = expenses.filter(e => e.category === 'taxes').reduce((s, e) => s + e.amount, 0)
  const operationalExpenses = fixedExpenses + variableExpenses
  const totalOutflow = personnelCost + operationalExpenses + taxes // total cash out

  // IVA soportado deducible — VAT paid on business expenses (excludes tax_payment rows)
  const ivaDeductible = expenses
    .filter(e => e.vatDeductible === true)
    .reduce((s, e) => s + (e.vatAmount ?? 0), 0)
  const ivaExpensesUnknown = expenses.filter(e => e.vatTreatment === 'unknown').length

  // Payrolls — include pending (not just validated) to show real cost even before manual verification
  const payrolls = await prisma.payroll.findMany({
    where: { month, year, status: { notIn: ['ignored', 'error', 'duplicate'] } },
    include: { worker: true },
  })
  const payrollCost = payrolls.reduce((s, p) => s + (p.totalCompanyCost ?? 0), 0)
  const payrollCostMissing = payrolls.length > 0 && payrollCost === 0

  // Bank transactions
  const bankTxs = await prisma.bankTransaction.findMany({
    where: { month, year, status: { notIn: ['ignored'] } },
  })
  // Traspasos internos NO cuentan como cobro ni salida bancaria. Un movimiento es
  // traspaso si lo es por categoría O por dirección (evita fugas si se desincronizan).
  const isTransfer = (t: { category: string | null; direction: string }) => t.category === 'transfer' || t.direction === 'transfer'
  const bankIncome = bankTxs.filter(t => t.direction === 'income' && !isTransfer(t)).reduce((s, t) => s + t.amount, 0)
  const bankExpense = bankTxs.filter(t => t.direction === 'expense' && !isTransfer(t)).reduce((s, t) => s + t.amount, 0)
  const bankTransfers = bankTxs.filter(isTransfer).reduce((s, t) => s + t.amount, 0)
  const bankUnknown = bankTxs.filter(t => t.direction === 'unknown').length
  const bankNeedsReview = bankTxs.filter(t => t.status === 'needs_review' && !isTransfer(t)).length
  const hasBankData = bankTxs.length > 0
  const lastBalanceTx = bankTxs
    .filter(t => t.balanceAfter != null)
    .sort((a, b) => b.date.getTime() - a.date.getTime())[0]

  // Hours from HoursLog (WorkAssignment table is not used for hourly totals)
  const hoursLogsRaw = await prisma.hoursLog.findMany({
    where: { month, year, status: { not: 'ignored' } },
    include: { worker: true },
  })
  const hoursLogs = dedupeHoursLogs(hoursLogsRaw) // one record per worker/month — no over-counting
  const totalHours = hoursLogs.reduce((s, h) => s + (h.totalHours ?? 0), 0)
  const ratioHours = hoursLogs
    .filter(h => h.worker?.includeInHoursRatios !== false)
    .reduce((s, h) => s + (h.totalHours ?? 0), 0)

  // Clear pending invoices (legibles) — high confidence, complete data, just not manually verified
  const clearPending = pendingInvoices.filter(
    i => (i.confidence ?? 0) >= 0.7 && !i.needsPeriodReview && i.clientId && (i.baseAmount ?? 0) > 0
  )
  const clearPendingAmount = clearPending.reduce((s, i) => s + (i.baseAmount ?? 0), 0)

  // Key financial calculations
  const grossMargin = incomeWithoutVat - payrollCost
  const grossMarginPct = incomeWithoutVat > 0 ? grossMargin / incomeWithoutVat : null
  const operationalResult = incomeWithoutVat - operationalExpenses - payrollCost
  const estimatedResult = incomeWithoutVat - totalOutflow
  const ratioPayrollCost = payrolls
    .filter(p => p.worker?.includeInHoursRatios !== false)
    .reduce((s, p) => s + (p.totalCompanyCost ?? 0), 0)
  const avgIncomePerHour = ratioHours > 0 ? incomeWithoutVat / ratioHours : null
  const avgCostPerHour = ratioHours > 0 ? ratioPayrollCost / ratioHours : null

  // Pending reviews
  const pendingInvoiceCount = invoices.filter(i => i.status === 'pending').length
  const errorInvoiceCount = invoices.filter(i => i.status === 'error').length
  const pendingPayrolls = payrolls.filter(p => p.status === 'pending').length
  const reviewItems = await prisma.reviewItem.count({ where: { status: 'pending' } })
  const clientsWithoutHours = 0

  // Invoices without date (need attention)
  const invoicesWithoutDate = await prisma.invoice.count({
    where: { month: null, status: { notIn: ['ignored', 'duplicate'] } },
  })

  // Year chart data
  const yearData = await buildYearChartData(year)

  // Category breakdown (for pie chart)
  const categoryBreakdown = [
    { name: 'Personal', value: personnelCost, fill: '#3b82f6' },
    { name: 'Fijos', value: fixedExpenses, fill: '#8b5cf6' },
    { name: 'Variables', value: variableExpenses, fill: '#f59e0b' },
    { name: 'Impuestos', value: taxes, fill: '#ef4444' },
  ].filter(c => c.value > 0)

  // Worker ranking
  const workerRanking = await buildWorkerRanking(month, year)

  // Client ranking
  const clientRanking = validatedInvoices
    .reduce<Record<string, { clientId: string; name: string; income: number }>>((acc, inv) => {
      const key = inv.clientId ?? inv.detectedClientName ?? 'unknown'
      if (!acc[key]) acc[key] = { clientId: key, name: inv.client?.displayName ?? inv.detectedClientName ?? '?', income: 0 }
      acc[key].income += inv.baseAmount ?? 0
      return acc
    }, {})

  return NextResponse.json({
    period: { month, year },
    income: {
      withoutVat: incomeWithoutVat,
      withoutVatPending: incomeWithoutVatPending,
      vat: vatAmount,
      withVat: incomeWithVat,
      clearPending: clearPending.length,
      clearPendingAmount,
      detected: incomeWithoutVat + clearPendingAmount,
    },
    iva: {
      repercutido: vatAmount,
      soportado: Math.round(ivaDeductible * 100) / 100,
      liquidar: Math.round((vatAmount - ivaDeductible) * 100) / 100,
      unknownExpenses: ivaExpensesUnknown,
    },
    expenses: {
      personnel: personnelCost,
      fixed: fixedExpenses,
      variable: variableExpenses,
      taxes,
      operational: operationalExpenses,
      total: totalOutflow,
    },
    payrolls: { total: payrollCost, count: payrolls.length, costMissing: payrollCostMissing },
    margins: {
      gross: grossMargin,
      grossPct: grossMarginPct,
      operational: operationalResult,
      estimatedResult,
    },
    banco: {
      income: Math.round(bankIncome * 100) / 100,
      expense: Math.round(bankExpense * 100) / 100,
      transfers: Math.round(bankTransfers * 100) / 100,
      net: Math.round((bankIncome - bankExpense) * 100) / 100,
      unknown: bankUnknown,
      hasBankData,
      balanceEnd: lastBalanceTx?.balanceAfter != null ? Math.round(lastBalanceTx.balanceAfter * 100) / 100 : null,
      balanceDate: lastBalanceTx?.date ?? null,
      diffIncome: Math.round((incomeWithVat - bankIncome) * 100) / 100,
      diffExpense: Math.round((totalOutflow - bankExpense) * 100) / 100,
    },
    hours: { total: totalHours, avgIncome: avgIncomePerHour, avgCost: avgCostPerHour },
    pending: {
      invoices: pendingInvoiceCount,
      invoicesError: errorInvoiceCount,
      invoicesWithoutDate,
      payrolls: pendingPayrolls,
      reviewItems,
      clientsWithoutHours,
      expensesUnknownVat: ivaExpensesUnknown,
      bankUnknown,
      bankNeedsReview,
    },
    charts: {
      yearData,
      categoryBreakdown,
      workerRanking,
      clientRanking: Object.values(clientRanking).sort((a, b) => b.income - a.income).slice(0, 8),
    },
  })
}

async function buildYearChartData(year: number) {
  const months = Array.from({ length: 12 }, (_, i) => i + 1)
  return Promise.all(months.map(async month => {
    const inv = await prisma.invoice.findMany({ where: { month, year, status: 'validated' } })
    const exp = await prisma.expense.findMany({ where: { month, year } })
    const income = inv.reduce((s, i) => s + (i.baseAmount ?? 0), 0)
    const personnel = exp.filter(e => e.category === 'personnel').reduce((s, e) => s + e.amount, 0)
    const operational = exp.filter(e => e.category !== 'personnel' && e.category !== 'taxes').reduce((s, e) => s + e.amount, 0)
    const taxesAmt = exp.filter(e => e.category === 'taxes').reduce((s, e) => s + e.amount, 0)
    const totalExp = personnel + operational + taxesAmt
    return { month, income, expenses: totalExp, personnel, operational, taxes: taxesAmt, margin: income - totalExp }
  }))
}

async function buildAnnualResponse(year: number) {
  const yearData = await buildYearChartData(year)
  const allBankTxs = await prisma.bankTransaction.findMany({ where: { year, status: { notIn: ['ignored'] } } })
  const isTransfer = (t: { category: string | null; direction: string }) => t.category === 'transfer' || t.direction === 'transfer'
  const annualBankIncome = allBankTxs.filter(t => t.direction === 'income' && !isTransfer(t)).reduce((s, t) => s + t.amount, 0)
  const annualBankExpense = allBankTxs.filter(t => t.direction === 'expense' && !isTransfer(t)).reduce((s, t) => s + t.amount, 0)
  const annualBankTransfers = allBankTxs.filter(isTransfer).reduce((s, t) => s + t.amount, 0)
  const annualBankUnknown = allBankTxs.filter(t => t.direction === 'unknown').length
  const annualBankNeedsReview = allBankTxs.filter(t => t.status === 'needs_review' && !isTransfer(t)).length
  const annualLastBalanceTx = allBankTxs
    .filter(t => t.balanceAfter != null)
    .sort((a, b) => b.date.getTime() - a.date.getTime())[0]

  const totalIncome = yearData.reduce((s, m) => s + m.income, 0)
  const totalPersonnel = yearData.reduce((s, m) => s + m.personnel, 0)
  const totalOperational = yearData.reduce((s, m) => s + m.operational, 0)
  const totalTaxes = yearData.reduce((s, m) => s + m.taxes, 0)
  const totalExpenses = totalPersonnel + totalOperational + totalTaxes

  const vatAmount = (await prisma.invoice.aggregate({
    where: { year, status: 'validated' },
    _sum: { vatAmount: true, totalAmount: true },
  }))
  const totalVat = vatAmount._sum.vatAmount ?? 0
  const totalWithVat = vatAmount._sum.totalAmount ?? 0

  const pendingInvoiceCount = await prisma.invoice.count({ where: { year, status: 'pending' } })
  const errorInvoiceCount = await prisma.invoice.count({ where: { year, status: 'error' } })
  const pendingPayrolls = await prisma.payroll.count({ where: { year, status: 'pending' } })
  const reviewItems = await prisma.reviewItem.count({ where: { status: 'pending' } })
  const invoicesWithoutDate = await prisma.invoice.count({
    where: { month: null, status: { notIn: ['ignored', 'duplicate'] } },
  })

  const hoursLogsRaw = await prisma.hoursLog.findMany({
    where: { year, status: { not: 'ignored' } },
  })
  const totalHours = sumHours(hoursLogsRaw) // dedup per worker/month — no over-counting
  const allWorkersForRatios = await prisma.worker.findMany({ where: { status: 'active' } })
  const eligibleWorkerIdsForRatios = new Set(allWorkersForRatios.filter(w => w.includeInHoursRatios !== false).map(w => w.id))
  const ratioHours = sumHours(hoursLogsRaw.filter(h => h.workerId && eligibleWorkerIdsForRatios.has(h.workerId)))
  const annualPayrollsForRatios = await prisma.payroll.findMany({
    where: { year, status: { notIn: ['ignored', 'error', 'duplicate'] } },
    include: { worker: true },
  })
  const ratioPayrollCost = annualPayrollsForRatios
    .filter(p => p.worker?.includeInHoursRatios !== false)
    .reduce((s, p) => s + (p.totalCompanyCost ?? 0), 0)
  const avgIncome = ratioHours > 0 ? totalIncome / ratioHours : null

  const grossMargin = totalIncome - totalPersonnel
  const grossMarginPct = totalIncome > 0 ? grossMargin / totalIncome : null
  const operationalResult = totalIncome - totalOperational - totalPersonnel
  const estimatedResult = totalIncome - totalExpenses

  // IVA soportado deducible (annual)
  const allExpenses = await prisma.expense.findMany({ where: { year } })
  const annualIvaDeductible = allExpenses
    .filter(e => e.vatDeductible === true)
    .reduce((s, e) => s + (e.vatAmount ?? 0), 0)
  const annualIvaUnknown = allExpenses.filter(e => e.vatTreatment === 'unknown').length

  const workerRanking = await buildWorkerRankingAnnual(year)

  const allInvoices = await prisma.invoice.findMany({
    where: { year, status: 'validated' },
    include: { client: true },
  })
  const clientRanking = allInvoices
    .reduce<Record<string, { clientId: string; name: string; income: number }>>((acc, inv) => {
      const key = inv.clientId ?? inv.detectedClientName ?? 'unknown'
      if (!acc[key]) acc[key] = { clientId: key, name: inv.client?.displayName ?? inv.detectedClientName ?? '?', income: 0 }
      acc[key].income += inv.baseAmount ?? 0
      return acc
    }, {})

  const categoryBreakdown = [
    { name: 'Personal', value: totalPersonnel, fill: '#3b82f6' },
    { name: 'Fijos+Variables', value: totalOperational, fill: '#8b5cf6' },
    { name: 'Impuestos', value: totalTaxes, fill: '#ef4444' },
  ].filter(c => c.value > 0)

  return NextResponse.json({
    period: { month: 0, year },
    income: {
      withoutVat: totalIncome,
      withoutVatPending: 0,
      vat: totalVat,
      withVat: totalWithVat,
    },
    iva: {
      repercutido: totalVat,
      soportado: Math.round(annualIvaDeductible * 100) / 100,
      liquidar: Math.round((totalVat - annualIvaDeductible) * 100) / 100,
      unknownExpenses: annualIvaUnknown,
    },
    expenses: {
      personnel: totalPersonnel,
      fixed: totalOperational,
      variable: 0,
      taxes: totalTaxes,
      operational: totalOperational,
      total: totalExpenses,
    },
    payrolls: { total: totalPersonnel },
    margins: {
      gross: grossMargin,
      grossPct: grossMarginPct,
      operational: operationalResult,
      estimatedResult,
    },
    banco: {
      income: Math.round(annualBankIncome * 100) / 100,
      expense: Math.round(annualBankExpense * 100) / 100,
      transfers: Math.round(annualBankTransfers * 100) / 100,
      net: Math.round((annualBankIncome - annualBankExpense) * 100) / 100,
      unknown: annualBankUnknown,
      hasBankData: allBankTxs.length > 0,
      balanceEnd: annualLastBalanceTx?.balanceAfter != null ? Math.round(annualLastBalanceTx.balanceAfter * 100) / 100 : null,
      balanceDate: annualLastBalanceTx?.date ?? null,
      diffIncome: Math.round((totalWithVat - annualBankIncome) * 100) / 100,
      diffExpense: Math.round((totalExpenses - annualBankExpense) * 100) / 100,
    },
    hours: { total: totalHours, avgIncome, avgCost: ratioHours > 0 ? ratioPayrollCost / ratioHours : null },
    pending: {
      invoices: pendingInvoiceCount,
      invoicesError: errorInvoiceCount,
      invoicesWithoutDate,
      payrolls: pendingPayrolls,
      reviewItems,
      clientsWithoutHours: 0,
      expensesUnknownVat: annualIvaUnknown,
      bankUnknown: annualBankUnknown,
      bankNeedsReview: annualBankNeedsReview,
    },
    charts: {
      yearData,
      categoryBreakdown,
      workerRanking,
      clientRanking: Object.values(clientRanking).sort((a, b) => b.income - a.income).slice(0, 8),
    },
  })
}

async function buildWorkerRankingAnnual(year: number) {
  const workers = await prisma.worker.findMany({ where: { status: 'active' } })
  const hoursLogs = dedupeHoursLogs(await prisma.hoursLog.findMany({ where: { year, status: { not: 'ignored' } } }))
  const payrolls = await prisma.payroll.findMany({ where: { year } })

  const totalIncome = (await prisma.invoice.aggregate({
    where: { year, status: 'validated' },
    _sum: { baseAmount: true },
  }))._sum.baseAmount ?? 0

  // Only workers that count towards hourly ratios are eligible for income allocation
  const eligibleWorkers = workers.filter(w => (w as any).includeInHoursRatios !== false)
  const totalEligibleHours = hoursLogs
    .filter(h => eligibleWorkers.some(w => w.id === h.workerId))
    .reduce((s, h) => s + (h.totalHours ?? 0), 0)

  return workers.map(worker => {
    const workerHours = hoursLogs.filter(h => h.workerId === worker.id).reduce((s, h) => s + (h.totalHours ?? 0), 0)
    const isEligible = (worker as any).includeInHoursRatios !== false
    const income = isEligible && totalEligibleHours > 0
      ? totalIncome * (workerHours / totalEligibleHours)
      : 0
    const cost = payrolls.filter(p => p.workerId === worker.id).reduce((s, p) => s + ((p as any).totalCompanyCost ?? 0), 0)
    return {
      name: worker.name,
      income: Math.round(income * 100) / 100,
      cost,
      margin: Math.round((income - cost) * 100) / 100,
      marginPct: income > 0 ? Math.round((income - cost) / income * 1000) / 10 : 0,
      hours: workerHours,
    }
  }).filter(w => w.hours > 0 || w.cost > 0).sort((a, b) => b.income - a.income)
}

// Uses HoursLog (not WorkAssignment) — WorkAssignment table is empty
async function buildWorkerRanking(month: number, year: number) {
  const workers = await prisma.worker.findMany({ where: { status: 'active' } })
  const hoursLogs = dedupeHoursLogs(await prisma.hoursLog.findMany({ where: { month, year, status: { not: 'ignored' } } }))
  const payrolls = await prisma.payroll.findMany({
    where: { month, year, status: { notIn: ['ignored', 'error', 'duplicate'] } },
  })

  const invoices = await prisma.invoice.findMany({ where: { month, year, status: 'validated' } })
  const totalIncome = invoices.reduce((s, i) => s + (i.baseAmount ?? 0), 0)

  const eligibleWorkers = workers.filter(w => (w as any).includeInHoursRatios !== false)
  const totalEligibleHours = hoursLogs
    .filter(h => eligibleWorkers.some(w => w.id === h.workerId))
    .reduce((s, h) => s + (h.totalHours ?? 0), 0)

  return workers.map(worker => {
    const workerHours = hoursLogs.filter(h => h.workerId === worker.id).reduce((s, h) => s + (h.totalHours ?? 0), 0)
    const isEligible = (worker as any).includeInHoursRatios !== false
    const income = isEligible && totalEligibleHours > 0
      ? totalIncome * (workerHours / totalEligibleHours)
      : 0
    const cost = payrolls.filter(p => p.workerId === worker.id).reduce((s, p) => s + ((p as any).totalCompanyCost ?? 0), 0)
    return {
      name: worker.name,
      income: Math.round(income * 100) / 100,
      cost,
      margin: Math.round((income - cost) * 100) / 100,
      marginPct: income > 0 ? Math.round((income - cost) / income * 1000) / 10 : 0,
      hours: workerHours,
    }
  }).filter(w => w.hours > 0 || w.cost > 0).sort((a, b) => b.income - a.income)
}
