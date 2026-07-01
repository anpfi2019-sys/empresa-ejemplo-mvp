import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { MONTH_NAMES } from '@/lib/utils'
import { dedupeHoursLogs } from '@/lib/hours'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const year = parseInt(searchParams.get('year') || String(new Date().getFullYear()))

  const [invoices, expenses, payrolls, hoursLogsRaw, workers] = await Promise.all([
    prisma.invoice.findMany({ where: { year, status: 'validated' } }),
    prisma.expense.findMany({ where: { year } }),
    prisma.payroll.findMany({ where: { year, status: 'validated' }, include: { worker: true } }),
    prisma.hoursLog.findMany({ where: { year, status: { not: 'ignored' } }, include: { worker: true } }),
    prisma.worker.findMany({ where: { status: 'active' } }),
  ])
  const hoursLogs = dedupeHoursLogs(hoursLogsRaw)
  const eligibleWorkerIds = new Set(workers.filter(w => w.includeInHoursRatios !== false).map(w => w.id))

  const monthly = MONTH_NAMES.map((name, i) => {
    const m = i + 1
    const mInvoices = invoices.filter(x => x.month === m)
    const mExpenses = expenses.filter(x => x.month === m)
    const mPayrolls = payrolls.filter(x => x.month === m)
    const mHoursLogs = hoursLogs.filter(x => x.month === m && x.workerId && eligibleWorkerIds.has(x.workerId))

    const income = mInvoices.reduce((s, x) => s + (x.baseAmount ?? 0), 0)
    const totalExp = mExpenses.reduce((s, x) => s + x.amount, 0)
    const payrollCost = mPayrolls.reduce((s, x) => s + (x.totalCompanyCost ?? 0), 0)
    const hours = mHoursLogs.reduce((s, x) => s + (x.totalHours ?? 0), 0)
    const margin = income - payrollCost

    return {
      month: m, name,
      income, totalExpenses: totalExp, payrollCost,
      grossMargin: margin,
      estimatedResult: income - totalExp,
      hours,
      hasData: income > 0 || totalExp > 0,
    }
  })

  const totalIncome = monthly.reduce((s, m) => s + m.income, 0)
  const totalExpenses = monthly.reduce((s, m) => s + m.totalExpenses, 0)
  const totalHours = monthly.reduce((s, m) => s + m.hours, 0)
  const totalMargin = monthly.reduce((s, m) => s + m.grossMargin, 0)
  const totalResult = monthly.reduce((s, m) => s + m.estimatedResult, 0)
  const bestIncomeMonth = monthly.reduce((best, m) => m.income > best.income ? m : best, monthly[0])
  const bestExpensesMonth = monthly.reduce((best, m) => m.totalExpenses > best.totalExpenses ? m : best, monthly[0])

  const totalEligibleHours = hoursLogs
    .filter(h => h.workerId && eligibleWorkerIds.has(h.workerId))
    .reduce((s, h) => s + (h.totalHours ?? 0), 0)

  // Annual worker ranking
  const workerRanking = workers.map(w => {
    const workerHours = hoursLogs.filter(h => h.workerId === w.id).reduce((s, h) => s + (h.totalHours ?? 0), 0)
    const isEligible = w.includeInHoursRatios !== false
    const income = isEligible && totalEligibleHours > 0 ? totalIncome * (workerHours / totalEligibleHours) : 0
    const cost = payrolls.filter(p => p.workerId === w.id).reduce((s, p) => s + (p.totalCompanyCost ?? 0), 0)
    return { name: w.name, income: Math.round(income * 100) / 100, cost, hours: workerHours, margin: Math.round((income - cost) * 100) / 100 }
  }).sort((a, b) => b.income - a.income)

  return NextResponse.json({
    year,
    summary: {
      totalIncome, totalExpenses, totalHours, totalMargin, totalResult,
      grossMarginPct: totalIncome > 0 ? totalMargin / totalIncome : null,
      avgIncomePerHour: totalHours > 0 ? totalIncome / totalHours : null,
      bestIncomeMonth: bestIncomeMonth.name,
      bestExpensesMonth: bestExpensesMonth.name,
    },
    monthly,
    workerRanking,
  })
}
