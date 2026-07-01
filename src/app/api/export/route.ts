import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { MONTH_NAMES } from '@/lib/utils'

function toCSV(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const escape = (v: any) => {
    const s = String(v ?? '')
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [headers, ...rows].map(row => row.map(escape).join(',')).join('\n')
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const type = searchParams.get('type') ?? 'facturas'
  const month = searchParams.get('month') ? parseInt(searchParams.get('month')!) : undefined
  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!) : undefined

  let csv = ''
  let filename = `ejemplo_mvp_${type}`

  switch (type) {
    case 'facturas': {
      const where: any = {}
      if (month) where.month = month
      if (year) where.year = year
      const invoices = await prisma.invoice.findMany({ where, include: { client: true }, orderBy: [{ year: 'desc' }, { month: 'desc' }] })
      csv = toCSV(
        ['Estado', 'Mes', 'Año', 'Nº Factura', 'Cliente', 'Base imponible', 'IVA', 'Total', 'Notas'],
        invoices.map(i => [i.status, i.month ? MONTH_NAMES[i.month - 1] : '', i.year, i.invoiceNumber, i.client?.displayName ?? i.detectedClientName, i.baseAmount, i.vatAmount, i.totalAmount, i.notes])
      )
      break
    }
    case 'clientes': {
      const clients = await prisma.client.findMany({ orderBy: { displayName: 'asc' } })
      csv = toCSV(
        ['Nombre', 'Estado', 'Notas'],
        clients.map(c => [c.displayName, c.status, c.notes])
      )
      break
    }
    case 'gastos': {
      const where: any = {}
      if (month) where.month = month
      if (year) where.year = year
      const expenses = await prisma.expense.findMany({ where, orderBy: [{ year: 'desc' }, { month: 'desc' }] })
      csv = toCSV(
        ['Mes', 'Año', 'Concepto', 'Categoría', 'Importe', 'Banco', 'Observación'],
        expenses.map(e => [MONTH_NAMES[e.month - 1], e.year, e.concept, e.category, e.amount, e.bankName, e.observation])
      )
      break
    }
    case 'nominas': {
      const where: any = {}
      if (month) where.month = month
      if (year) where.year = year
      const payrolls = await prisma.payroll.findMany({ where, include: { worker: true }, orderBy: [{ year: 'desc' }, { month: 'desc' }] })
      csv = toCSV(
        ['Trabajadora', 'Mes', 'Año', 'Salario', 'SS Empresa', 'Coste total', 'Estado'],
        payrolls.map(p => [p.worker?.name ?? p.detectedWorkerName, MONTH_NAMES[(p.month ?? 1) - 1], p.year, p.salaryAmount, p.socialSecurityAmount, p.totalCompanyCost, p.status])
      )
      break
    }
    case 'trabajadoras': {
      const workers = await prisma.worker.findMany({ orderBy: { name: 'asc' } })
      csv = toCSV(
        ['Nombre', 'Estado', 'Horas semanales habituales', 'Notas'],
        workers.map(w => [w.name, w.status, w.weeklyHoursDefault, w.notes])
      )
      break
    }
    case 'resumen': {
      const expYear = year ?? new Date().getFullYear()
      const invoices = await prisma.invoice.findMany({ where: { year: expYear, status: 'validated' } })
      const expenses = await prisma.expense.findMany({ where: { year: expYear } })
      const payrolls = await prisma.payroll.findMany({ where: { year: expYear, status: 'validated' } })
      const assignments = await prisma.workAssignment.findMany({ where: { year: expYear } })

      const rows = MONTH_NAMES.map((name, i) => {
        const m = i + 1
        const income = invoices.filter(x => x.month === m).reduce((s, x) => s + (x.baseAmount ?? 0), 0)
        const totalExp = expenses.filter(x => x.month === m).reduce((s, x) => s + x.amount, 0)
        const payrollCost = payrolls.filter(x => x.month === m).reduce((s, x) => s + (x.totalCompanyCost ?? 0), 0)
        const hours = assignments.filter(x => x.month === m).reduce((s, x) => s + (x.hours ?? 0), 0)
        return [name, expYear, income, totalExp, payrollCost, income - payrollCost, income - totalExp, hours]
      })
      csv = toCSV(['Mes', 'Año', 'Ingresos', 'Gastos totales', 'Coste personal', 'Margen bruto', 'Resultado estimado', 'Horas'], rows)
      break
    }
    default:
      return NextResponse.json({ error: 'Unknown type' }, { status: 400 })
  }

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}.csv"`,
    },
  })
}
