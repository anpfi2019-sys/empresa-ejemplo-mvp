import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { dedupeHoursLogs, sumHours } from '@/lib/hours'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const month = searchParams.get('month') ? parseInt(searchParams.get('month')!) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined
  const workerId = searchParams.get('id')

  // Single worker detail with monthly evolution
  if (workerId) {
    return getWorkerDetail(workerId, year ?? new Date().getFullYear())
  }

  if (!month || !year) {
    const workers = await prisma.worker.findMany({ orderBy: { name: 'asc' } })
    return NextResponse.json(workers)
  }

  return getWorkersForMonth(month, year)
}

async function getWorkersForMonth(month: number, year: number) {
  const workers = await prisma.worker.findMany({
    orderBy: { name: 'asc' },
    include: {
      hoursLogs: { where: { month, year, status: { not: 'ignored' } } },
      payrolls: { where: { month, year } },
    },
  })

  // Total validated income for the month
  const totalIncome = (await prisma.invoice.aggregate({
    where: { month, year, status: 'validated' },
    _sum: { baseAmount: true },
  }))._sum.baseAmount ?? 0

  // Total eligible hours (workers that count towards hourly ratios)
  const eligibleWorkerIds = workers
    .filter(w => w.includeInHoursRatios !== false)
    .map(w => w.id)

  const eligibleHoursLogs = await prisma.hoursLog.findMany({
    where: { workerId: { in: eligibleWorkerIds }, month, year, status: { not: 'ignored' } },
  })
  const totalEligibleHours = sumHours(eligibleHoursLogs) // dedup per worker — no over-counting

  const enriched = workers.map(worker => {
    const hoursLog = dedupeHoursLogs(worker.hoursLogs)[0] // best single record for the month
    const payroll = worker.payrolls[0]
    const workerHours = hoursLog?.totalHours ?? 0
    const isEligible = worker.includeInHoursRatios !== false
    const generatedIncome = isEligible && totalEligibleHours > 0
      ? totalIncome * (workerHours / totalEligibleHours)
      : 0
    const companyCost = payroll?.totalCompanyCost ?? null
    const margin = companyCost !== null ? generatedIncome - companyCost : null
    const marginPct = generatedIncome > 0 && margin !== null ? margin / generatedIncome : null

    return {
      id: worker.id,
      name: worker.name,
      status: worker.status,
      workerType: worker.workerType,
      includeInHoursRatios: worker.includeInHoursRatios,
      weeklyHoursDefault: worker.weeklyHoursDefault,
      notes: worker.notes,
      generatedIncome: Math.round(generatedIncome * 100) / 100,
      companyCost,
      margin: margin !== null ? Math.round(margin * 100) / 100 : null,
      marginPct,
      hours: workerHours,
      hoursSource: hoursLog?.sourceType ?? null,
      hoursInconsistent: hoursLog?.inconsistentPeriod ?? false,
      incomePerHour: workerHours > 0 && isEligible ? Math.round(generatedIncome / workerHours * 100) / 100 : null,
      costPerHour: workerHours > 0 && companyCost ? Math.round(companyCost / workerHours * 100) / 100 : null,
      payrollStatus: payroll?.status ?? null,
      payrollNotes: payroll?.notes ?? null,
    }
  })

  return NextResponse.json(enriched)
}

async function getWorkerDetail(workerId: string, year: number) {
  const worker = await prisma.worker.findUnique({ where: { id: workerId } })
  if (!worker) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  // Monthly evolution for the year
  const months = Array.from({ length: 12 }, (_, i) => i + 1)

  const [payrolls, hoursLogsRaw] = await Promise.all([
    prisma.payroll.findMany({ where: { workerId, year } }),
    prisma.hoursLog.findMany({ where: { workerId, year, status: { not: 'ignored' } } }),
  ])
  const hoursLogs = dedupeHoursLogs(hoursLogsRaw) // one record per month — no over-counting

  // All workers for income share calculation
  const allWorkers = await prisma.worker.findMany({ where: { status: 'active' } })
  const eligibleWorkerIds = allWorkers.filter(w => w.includeInHoursRatios !== false).map(w => w.id)

  const monthly = await Promise.all(months.map(async (m) => {
    const payroll = payrolls.find(p => p.month === m)
    const hoursLog = hoursLogs.find(h => h.month === m)
    const hours = hoursLog?.totalHours ?? 0

    const totalIncome = (await prisma.invoice.aggregate({
      where: { month: m, year, status: 'validated' },
      _sum: { baseAmount: true },
    }))._sum.baseAmount ?? 0

    const totalEligibleHours = sumHours(await prisma.hoursLog.findMany({
      where: { workerId: { in: eligibleWorkerIds }, month: m, year, status: { not: 'ignored' } },
    }))

    const isEligible = worker.includeInHoursRatios !== false
    const income = isEligible && totalEligibleHours > 0 ? totalIncome * (hours / totalEligibleHours) : 0
    const cost = payroll?.totalCompanyCost ?? 0
    const margin = income - cost

    return {
      month: m,
      hours,
      income: Math.round(income * 100) / 100,
      cost,
      margin: Math.round(margin * 100) / 100,
      marginPct: income > 0 ? Math.round(margin / income * 1000) / 10 : null,
      totalDevengado: payroll?.totalDevengado ?? null,
      hasData: hours > 0 || cost > 0,
    }
  }))

  const activeMonths = monthly.filter(m => m.hasData)
  const totals = {
    income: activeMonths.reduce((s, m) => s + m.income, 0),
    cost: activeMonths.reduce((s, m) => s + m.cost, 0),
    hours: activeMonths.reduce((s, m) => s + m.hours, 0),
    margin: activeMonths.reduce((s, m) => s + m.margin, 0),
  }

  return NextResponse.json({
    ...worker,
    monthly,
    totals: {
      ...totals,
      income: Math.round(totals.income * 100) / 100,
      margin: Math.round(totals.margin * 100) / 100,
      marginPct: totals.income > 0 ? Math.round(totals.margin / totals.income * 1000) / 10 : null,
      avgIncomePerHour: totals.hours > 0 && worker.includeInHoursRatios !== false
        ? Math.round(totals.income / totals.hours * 100) / 100
        : null,
      avgCostPerHour: totals.hours > 0
        ? Math.round(totals.cost / totals.hours * 100) / 100
        : null,
    },
  })
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const worker = await prisma.worker.create({
    data: {
      name: body.name,
      status: 'active',
      workerType: body.workerType ?? 'operative',
      weeklyHoursDefault: body.weeklyHoursDefault ?? null,
      includeInHoursRatios: body.includeInHoursRatios ?? true,
      notes: body.notes ?? null,
    },
  })
  return NextResponse.json(worker, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const { id, ...data } = await req.json()
  const worker = await prisma.worker.update({
    where: { id },
    data: {
      status: data.status,
      workerType: data.workerType,
      weeklyHoursDefault: data.weeklyHoursDefault ?? null,
      includeInHoursRatios: data.includeInHoursRatios,
      notes: data.notes ?? null,
    },
  })
  return NextResponse.json(worker)
}
