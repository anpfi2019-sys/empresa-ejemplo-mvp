import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()
const YEAR = 2026

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`ERROR: ${message}`)
  console.log(`OK: ${message}`)
}

const money = (value: number) => Math.round(value * 100) / 100

async function main() {
  const [clients, workers, invoices, expenses, payrolls, hoursLogs, assignments, defaults, bank, snapshots, settings, uploadedFiles] = await Promise.all([
    prisma.client.findMany(),
    prisma.worker.findMany(),
    prisma.invoice.findMany({ where: { year: YEAR } }),
    prisma.expense.findMany({ where: { year: YEAR } }),
    prisma.payroll.findMany({ where: { year: YEAR } }),
    prisma.hoursLog.findMany({ where: { year: YEAR } }),
    prisma.workAssignment.findMany({ where: { year: YEAR } }),
    prisma.clientDefaultAssignment.findMany(),
    prisma.bankTransaction.findMany({ where: { year: YEAR } }),
    prisma.monthlySnapshot.findMany({ where: { year: YEAR } }),
    prisma.appSetting.findMany(),
    prisma.uploadedFile.findMany(),
  ])

  assert(clients.length === 12, '12 clientes ficticios')
  assert(new Set(clients.map(client => client.displayName.toLowerCase())).size === clients.length, 'sin clientes duplicados')
  assert(workers.length === 7 && workers.filter(worker => worker.includeInHoursRatios).length === 6, '7 trabajadoras y 6 perfiles operativos')
  assert(defaults.length === clients.length, 'una pauta habitual por cliente')
  assert(invoices.length === 144, '144 facturas anuales')
  assert(assignments.length === 144, '144 asignaciones mensuales')
  assert(payrolls.length === 84, '84 nóminas anuales')
  assert(hoursLogs.length === 72, '72 registros mensuales de horas operativas')
  assert(snapshots.length === 12, '12 cierres mensuales')
  assert(uploadedFiles.length === 0, 'ningún documento real incluido')
  assert(settings.some(setting => setting.key === 'demo_mode' && setting.value === 'true'), 'modo de demostración identificado')

  for (let month = 1; month <= 12; month++) {
    const monthInvoices = invoices.filter(invoice => invoice.month === month)
    const monthAssignments = assignments.filter(assignment => assignment.month === month)
    const monthPayrolls = payrolls.filter(payroll => payroll.month === month)
    const monthHours = hoursLogs.filter(log => log.month === month)
    const invoicedClients = new Set(monthInvoices.map(invoice => invoice.clientId).filter((clientId): clientId is string => Boolean(clientId)))
    const assignedClients = new Set(monthAssignments.map(assignment => assignment.clientId))

    assert(monthInvoices.length === 12, `mes ${month}: 12 facturas`)
    assert(monthPayrolls.length === 7, `mes ${month}: 7 nóminas`)
    assert(monthHours.length === 6, `mes ${month}: horas de 6 perfiles operativos`)
    assert([...invoicedClients].every(clientId => assignedClients.has(clientId)), `mes ${month}: todos los clientes facturados tienen horas`)

    for (const worker of workers.filter(worker => worker.includeInHoursRatios)) {
      const assigned = monthAssignments.filter(item => item.workerId === worker.id).reduce((sum, item) => sum + (item.hours ?? 0), 0)
      const logged = monthHours.find(item => item.workerId === worker.id)?.totalHours ?? 0
      assert(Math.abs(assigned - logged) < 0.11, `mes ${month}: horas de ${worker.name} sin duplicados`)
    }

    const personnelExpense = expenses.find(expense => expense.month === month && expense.category === 'personnel')
    const payrollCost = money(monthPayrolls.reduce((sum, payroll) => sum + (payroll.totalCompanyCost ?? 0), 0))
    assert(personnelExpense?.amount === payrollCost, `mes ${month}: gasto de personal coincide con nóminas`)
  }

  assert(invoices.every(invoice => invoice.status === 'validated' && invoice.clientId && invoice.baseAmount && invoice.vatAmount && invoice.totalAmount), 'facturas completas, validadas y asociadas')
  assert(invoices.every(invoice => money((invoice.baseAmount ?? 0) + (invoice.vatAmount ?? 0)) === invoice.totalAmount), 'base + IVA = total en todas las facturas')
  assert(expenses.every(expense => expense.vatTreatment !== 'unknown'), 'todos los gastos tienen tratamiento de IVA')

  const taxPayments = expenses.filter(expense => ['MODELO 303', 'MODELO 111'].includes(expense.concept))
  assert(taxPayments.length === 6, 'tres pagos Modelo 303 y tres pagos Modelo 111')
  assert(taxPayments.every(expense => expense.vatTreatment === 'tax_payment' && expense.vatDeductible === false && expense.vatAmount === 0), 'pagos fiscales fuera del IVA soportado')

  const isTransfer = (transaction: (typeof bank)[number]) => transaction.direction === 'transfer' || transaction.category === 'transfer'
  const bankIncome = money(bank.filter(transaction => transaction.direction === 'income' && !isTransfer(transaction)).reduce((sum, transaction) => sum + transaction.amount, 0))
  const bankExpense = money(bank.filter(transaction => transaction.direction === 'expense' && !isTransfer(transaction)).reduce((sum, transaction) => sum + transaction.amount, 0))
  const invoiceTotal = money(invoices.reduce((sum, invoice) => sum + (invoice.totalAmount ?? 0), 0))
  const expenseTotal = money(expenses.reduce((sum, expense) => sum + expense.amount, 0))
  const transfers = bank.filter(isTransfer)

  assert(bankIncome === invoiceTotal, 'banco compara cobros con facturación con IVA')
  assert(bankExpense === expenseTotal, 'salidas bancarias coinciden con gastos totales')
  assert(transfers.length === 4 && money(transfers.reduce((sum, transaction) => sum + transaction.amount, 0)) === 6000, 'traspasos identificados y excluibles')
  assert(bank.filter(transaction => !isTransfer(transaction)).every(transaction => transaction.status === 'matched' && transaction.matchedEntityId), 'conciliación bancaria con entidades reales')
  assert(bank.every(transaction => transaction.balanceAfter !== null), 'todos los movimientos conservan saldo posterior')

  const lastBankTransaction = [...bank].sort((a, b) => b.date.getTime() - a.date.getTime())[0]
  const expectedBalance = money(12500 + bankIncome - bankExpense)
  assert(lastBankTransaction?.balanceAfter === expectedBalance, 'saldo final coherente con saldo inicial y flujo neto')

  console.log('\nDemo verificada correctamente.')
  console.log(`Facturación anual con IVA: ${invoiceTotal.toFixed(2)} EUR`)
  console.log(`Gastos y pagos anuales: ${expenseTotal.toFixed(2)} EUR`)
  console.log(`Saldo final: ${expectedBalance.toFixed(2)} EUR`)
}

main()
  .catch(error => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => prisma.$disconnect())
