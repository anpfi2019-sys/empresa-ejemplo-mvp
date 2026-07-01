import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { dedupeHoursLogs } from '@/lib/hours'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const month = parseInt(searchParams.get('month') || String(new Date().getMonth() + 1))
  const year = parseInt(searchParams.get('year') || String(new Date().getFullYear()))

  const [invoices, expenses, payrolls, assignments, hoursLogsRaw] = await Promise.all([
    prisma.invoice.findMany({ where: { month, year, status: 'validated' }, include: { client: true } }),
    prisma.expense.findMany({ where: { month, year } }),
    prisma.payroll.findMany({ where: { month, year, status: 'validated' }, include: { worker: true } }),
    prisma.workAssignment.findMany({ where: { month, year }, include: { client: true, worker: true } }),
    prisma.hoursLog.findMany({ where: { month, year, status: { not: 'ignored' } }, include: { worker: true } }),
  ])

  const incomeWithoutVat = invoices.reduce((s, i) => s + (i.baseAmount ?? 0), 0)
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0)
  const personnelCost = expenses.filter(e => e.category === 'personnel').reduce((s, e) => s + e.amount, 0)
  const fixedExpenses = expenses.filter(e => e.category === 'fixed').reduce((s, e) => s + e.amount, 0)
  const variableExpenses = expenses.filter(e => e.category === 'variable').reduce((s, e) => s + e.amount, 0)
  const taxes = expenses.filter(e => e.category === 'taxes').reduce((s, e) => s + e.amount, 0)
  const hoursLogs = dedupeHoursLogs(hoursLogsRaw)
  const ratioHours = hoursLogs
    .filter(h => h.worker?.includeInHoursRatios !== false)
    .reduce((s, h) => s + (h.totalHours ?? 0), 0)
  const payrollCost = payrolls.reduce((s, p) => s + (p.totalCompanyCost ?? 0), 0)
  const ratioPayrollCost = payrolls
    .filter(p => p.worker?.includeInHoursRatios !== false)
    .reduce((s, p) => s + (p.totalCompanyCost ?? 0), 0)

  const grossMargin = incomeWithoutVat - payrollCost
  const estimatedResult = incomeWithoutVat - totalExpenses

  // Per-worker ratios
  const workers = await prisma.worker.findMany({ where: { status: 'active' } })
  const workerRatios = workers.map(worker => {
    const hoursLog = hoursLogs.find(h => h.workerId === worker.id)
    const hours = hoursLog?.totalHours ?? 0
    const isEligible = worker.includeInHoursRatios !== false
    const income = isEligible && ratioHours > 0 ? incomeWithoutVat * (hours / ratioHours) : 0
    const payroll = payrolls.find(p => p.workerId === worker.id)
    const cost = payroll?.totalCompanyCost ?? 0
    return {
      workerId: worker.id, name: worker.name,
      includeInHoursRatios: worker.includeInHoursRatios,
      income: Math.round(income * 100) / 100,
      cost,
      margin: Math.round((income - cost) * 100) / 100,
      marginPct: income > 0 ? (income - cost) / income : null,
      hours,
      incomePerHour: hours > 0 && isEligible ? income / hours : null,
      costPerHour: hours > 0 && cost > 0 ? cost / hours : null,
      hasMissingData: isEligible && (!payroll?.totalCompanyCost || hours === 0),
    }
  })

  // Per-client ratios
  const clientMap = new Map<string, { name: string; income: number; hours: number; workers: string[] }>()
  invoices.forEach(inv => {
    const key = inv.clientId ?? inv.detectedClientName ?? '?'
    if (!clientMap.has(key)) clientMap.set(key, { name: inv.client?.displayName ?? inv.detectedClientName ?? '?', income: 0, hours: 0, workers: [] })
    clientMap.get(key)!.income += inv.baseAmount ?? 0
  })
  const ratioAssignments = assignments.filter(a => a.worker.includeInHoursRatios !== false)
  ratioAssignments.forEach(a => {
    const client = invoices.find(i => i.clientId === a.clientId)
    if (!client) return
    const key = a.clientId
    if (clientMap.has(key)) {
      clientMap.get(key)!.hours += a.hours ?? 0
      if (!clientMap.get(key)!.workers.includes(a.worker.name)) {
        clientMap.get(key)!.workers.push(a.worker.name)
      }
    }
  })

  const clientRatios = Array.from(clientMap.entries()).map(([key, data]) => ({
    clientId: key,
    name: data.name,
    income: Math.round(data.income * 100) / 100,
    hours: data.hours,
    workers: data.workers,
    incomePerHour: data.hours > 0 ? Math.round(data.income / data.hours * 100) / 100 : null,
    hasMissingHours: data.hours === 0,
  })).sort((a, b) => b.income - a.income)

  return NextResponse.json({
    period: { month, year },
    summary: {
      incomeWithoutVat, totalExpenses, personnelCost, fixedExpenses,
      variableExpenses, taxes, totalHours: ratioHours, payrollCost,
      grossMargin, estimatedResult,
      grossMarginPct: incomeWithoutVat > 0 ? grossMargin / incomeWithoutVat : null,
      avgIncomePerHour: ratioHours > 0 ? incomeWithoutVat / ratioHours : null,
      avgCostPerHour: ratioHours > 0 && ratioPayrollCost > 0 ? ratioPayrollCost / ratioHours : null,
    },
    workerRatios,
    clientRatios,
  })
}
