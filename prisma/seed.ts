import { Prisma, PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const YEAR = 2026
const WEEKS_PER_MONTH = 4.2

const workers = [
  { id: 'laura', name: 'Laura', weeklyHoursDefault: 35, monthlyHoursDefault: 147, workerType: 'operative', includeInHoursRatios: true, baseCost: 1850 },
  { id: 'marta', name: 'Marta', weeklyHoursDefault: 30, monthlyHoursDefault: 126, workerType: 'operative', includeInHoursRatios: true, baseCost: 1500 },
  { id: 'elena', name: 'Elena', weeklyHoursDefault: 35, monthlyHoursDefault: 147, workerType: 'operative', includeInHoursRatios: true, baseCost: 1750 },
  { id: 'nuria', name: 'Nuria', weeklyHoursDefault: 38, monthlyHoursDefault: 159.6, workerType: 'operative', includeInHoursRatios: true, baseCost: 2050 },
  { id: 'carla', name: 'Carla', weeklyHoursDefault: 30, monthlyHoursDefault: 126, workerType: 'operative', includeInHoursRatios: true, baseCost: 1650 },
  { id: 'sara', name: 'Sara', weeklyHoursDefault: 35, monthlyHoursDefault: 147, workerType: 'operative', includeInHoursRatios: true, baseCost: 1800 },
  { id: 'andrea', name: 'Andrea', weeklyHoursDefault: 20, monthlyHoursDefault: 84, workerType: 'admin_direction', includeInHoursRatios: false, baseCost: 1200 },
] as const

const clients = [
  { id: 'clinica-horizonte', name: 'Clínica Horizonte', legalName: 'Clínica Horizonte Salud S.L.', base: 2200, weeklyHours: 18, workerId: 'laura' },
  { id: 'coworking-central', name: 'Coworking Central', legalName: 'Espacios Central S.L.', base: 1850, weeklyHours: 14, workerId: 'marta' },
  { id: 'residencial-mirador', name: 'Residencial Mirador', legalName: 'Comunidad Residencial Mirador', base: 1450, weeklyHours: 11, workerId: 'elena' },
  { id: 'hotel-mar-azul', name: 'Hotel Mar Azul', legalName: 'Hospitalidad Mar Azul S.L.', base: 3100, weeklyHours: 24, workerId: 'nuria' },
  { id: 'oficina-atlas', name: 'Oficina Atlas', legalName: 'Atlas Consultoría S.L.', base: 1675, weeklyHours: 13, workerId: 'elena' },
  { id: 'logistica-norte', name: 'Centro Logístico Norte', legalName: 'Operaciones Norte S.A.', base: 2900, weeklyHours: 25, workerId: 'carla' },
  { id: 'academia-prisma', name: 'Academia Prisma', legalName: 'Formación Prisma S.L.', base: 1150, weeklyHours: 9, workerId: 'marta' },
  { id: 'comunidad-jardines', name: 'Comunidad Jardines', legalName: 'Comunidad de Propietarios Jardines', base: 980, weeklyHours: 7, workerId: 'elena' },
  { id: 'gimnasio-orbita', name: 'Gimnasio Órbita', legalName: 'Órbita Bienestar S.L.', base: 1520, weeklyHours: 12, workerId: 'nuria' },
  { id: 'estudio-nexo', name: 'Estudio Nexo', legalName: 'Nexo Creativo S.L.', base: 875, weeklyHours: 6, workerId: 'laura' },
  { id: 'restaurante-brisa', name: 'Restaurante Brisa', legalName: 'Restauración Brisa S.L.', base: 1950, weeklyHours: 15, workerId: 'sara' },
  { id: 'laboratorio-delta', name: 'Laboratorio Delta', legalName: 'Laboratorio Delta Calidad S.L.', base: 2300, weeklyHours: 18, workerId: 'sara' },
] as const

const money = (value: number) => Math.round(value * 100) / 100
const oneDecimal = (value: number) => Math.round(value * 10) / 10
const atNoonUtc = (month: number, day: number, minute = 0) => new Date(Date.UTC(YEAR, month - 1, day, 12, minute, 0))

function serviceFactor(clientId: string, month: number) {
  if (clientId === 'hotel-mar-azul' && [7, 8].includes(month)) return 1.15
  if (clientId === 'academia-prisma' && [7, 8].includes(month)) return 0.75
  if (clientId === 'restaurante-brisa' && month === 12) return 1.1
  return 1
}

async function insertInChunks<T>(data: T[], writer: (chunk: T[]) => Promise<unknown>) {
  for (let index = 0; index < data.length; index += 25) {
    await writer(data.slice(index, index + 25))
  }
}

async function clearDemoData() {
  await prisma.bankTransaction.deleteMany()
  await prisma.reviewItem.deleteMany()
  await prisma.monthlySnapshot.deleteMany()
  await prisma.workAssignment.deleteMany()
  await prisma.clientDefaultAssignment.deleteMany()
  await prisma.hoursLog.deleteMany()
  await prisma.payroll.deleteMany()
  await prisma.invoice.deleteMany()
  await prisma.expense.deleteMany()
  await prisma.clientSimilarityDecision.deleteMany()
  await prisma.clientAlias.deleteMany()
  await prisma.workerAlias.deleteMany()
  await prisma.client.deleteMany()
  await prisma.worker.deleteMany()
  await prisma.vatRule.deleteMany()
  await prisma.importBatch.deleteMany()
  await prisma.uploadedFile.deleteMany()
  await prisma.appSetting.deleteMany()
}

async function main() {
  console.log('Creando demo ficticia de Ejemplo MVP Servicios...')
  await clearDemoData()

  await prisma.appSetting.createMany({
    data: [
      { key: 'company_name', value: 'Ejemplo MVP Servicios S.L.' },
      { key: 'vat_rate', value: '21' },
      { key: 'demo_mode', value: 'true' },
      { key: 'demo_year', value: String(YEAR) },
    ],
  })

  await prisma.vatRule.createMany({
    data: [
      { id: 'vat-personnel', concept: 'NÓMINAS Y SEGURIDAD SOCIAL', vatRate: 0, vatTreatment: 'no_vat', vatDeductible: false, isDefault: false, notes: 'El coste laboral no lleva IVA.' },
      { id: 'vat-rent', concept: 'ALQUILER LOCAL', vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, isDefault: false },
      { id: 'vat-advisor', concept: 'GESTORÍA', vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, isDefault: false },
      { id: 'vat-supplies', concept: 'PRODUCTOS DE LIMPIEZA', vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, isDefault: false },
      { id: 'vat-subcontractor', concept: 'SERVICIO DE CRISTALES', vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, isDefault: false },
      { id: 'vat-insurance', concept: 'SEGURO RESPONSABILIDAD CIVIL', vatRate: 0, vatTreatment: 'no_vat', vatDeductible: false, isDefault: false },
      { id: 'vat-bank', concept: 'COMISIONES BANCARIAS', vatRate: 0, vatTreatment: 'no_vat', vatDeductible: false, isDefault: false },
      { id: 'vat-tax-303', concept: 'MODELO 303', vatRate: 0, vatTreatment: 'tax_payment', vatDeductible: false, isDefault: false, notes: 'Pago fiscal. Nunca se trata como IVA soportado.' },
      { id: 'vat-tax-111', concept: 'MODELO 111', vatRate: 0, vatTreatment: 'tax_payment', vatDeductible: false, isDefault: false, notes: 'Pago fiscal. Nunca se trata como IVA soportado.' },
      { id: 'vat-default', concept: '*', vatRate: 0, vatTreatment: 'unknown', vatDeductible: false, isDefault: true },
    ],
  })

  await prisma.worker.createMany({
    data: workers.map(({ baseCost: _baseCost, ...worker }) => ({
      ...worker,
      status: 'active',
      notes: worker.id === 'andrea' ? 'Administración y dirección; excluida de ratios operativos.' : 'Perfil operativo ficticio.',
    })),
  })

  await prisma.workerAlias.createMany({
    data: [
      { id: 'alias-laura', workerId: 'laura', alias: 'LAURA MARTÍN' },
      { id: 'alias-marta', workerId: 'marta', alias: 'MARTA SOLER' },
      { id: 'alias-elena', workerId: 'elena', alias: 'ELENA RUIZ' },
      { id: 'alias-nuria', workerId: 'nuria', alias: 'NURIA CAMPOS' },
      { id: 'alias-carla', workerId: 'carla', alias: 'CARLA VIDAL' },
      { id: 'alias-sara', workerId: 'sara', alias: 'SARA LÓPEZ' },
      { id: 'alias-andrea', workerId: 'andrea', alias: 'ANDREA MORA' },
    ],
  })

  await prisma.client.createMany({
    data: clients.map(client => ({
      id: client.id,
      displayName: client.name,
      legalName: client.legalName,
      status: 'active',
      notes: 'Cliente ficticio creado para la demo pública.',
    })),
  })

  await prisma.clientAlias.createMany({
    data: clients.map(client => ({ id: `alias-${client.id}`, clientId: client.id, alias: client.legalName })),
  })

  await prisma.clientDefaultAssignment.createMany({
    data: clients.map(client => ({
      id: `default-${client.id}`,
      clientId: client.id,
      primaryWorkerId: client.workerId,
      weeklyHoursDefault: client.weeklyHours,
      monthlyHoursDefault: oneDecimal(client.weeklyHours * WEEKS_PER_MONTH),
      effectiveFromMonth: 1,
      effectiveFromYear: YEAR,
      status: 'active',
      kind: 'default',
      source: 'demo_seed',
      notes: 'Pauta recurrente ficticia para todo 2026.',
    })),
  })

  const invoices: Prisma.InvoiceCreateManyInput[] = []
  const assignments: Prisma.WorkAssignmentCreateManyInput[] = []
  let invoiceSequence = 1

  for (let month = 1; month <= 12; month++) {
    for (const [clientIndex, client] of clients.entries()) {
      const factor = serviceFactor(client.id, month)
      const baseAmount = money(client.base * factor)
      const vatAmount = money(baseAmount * 0.21)
      const invoiceId = `invoice-${YEAR}-${String(month).padStart(2, '0')}-${client.id}`

      invoices.push({
        id: invoiceId,
        invoiceNumber: `MVP-${YEAR}-${String(invoiceSequence).padStart(4, '0')}`,
        date: atNoonUtc(month, 2 + clientIndex),
        issueMonth: month,
        issueYear: YEAR,
        month,
        year: YEAR,
        servicePeriodSource: 'demo_seed',
        servicePeriodConfidence: 1,
        needsPeriodReview: false,
        description: `Servicio recurrente de limpieza y mantenimiento · ${month}/${YEAR}`,
        clientId: client.id,
        detectedClientName: client.legalName,
        baseAmount,
        vatAmount,
        totalAmount: money(baseAmount + vatAmount),
        status: 'validated',
        confidence: 1,
        source: 'demo_seed',
        notes: 'Factura ficticia. No corresponde a ninguna empresa real.',
      })

      assignments.push({
        id: `assignment-${YEAR}-${String(month).padStart(2, '0')}-${client.id}`,
        clientId: client.id,
        workerId: client.workerId,
        month,
        year: YEAR,
        weeklyHours: oneDecimal(client.weeklyHours * factor),
        hours: oneDecimal(client.weeklyHours * WEEKS_PER_MONTH * factor),
        isTemporary: false,
        source: 'demo_seed',
        status: 'confirmed',
        notes: factor === 1 ? 'Pauta recurrente ficticia.' : 'Ajuste estacional ficticio.',
      })

      invoiceSequence += 1
    }
  }

  const payrolls: Prisma.PayrollCreateManyInput[] = []
  const hoursLogs: Prisma.HoursLogCreateManyInput[] = []
  const expenses: Prisma.ExpenseCreateManyInput[] = []

  for (let month = 1; month <= 12; month++) {
    const extraPayFactor = [6, 12].includes(month) ? 1.03 : 1
    let monthPersonnelCost = 0

    for (const worker of workers) {
      const totalCompanyCost = money(worker.baseCost * extraPayFactor)
      const totalDevengado = money(totalCompanyCost * 0.76)
      const netSalary = money(totalDevengado * 0.82)
      monthPersonnelCost = money(monthPersonnelCost + totalCompanyCost)

      payrolls.push({
        id: `payroll-${YEAR}-${String(month).padStart(2, '0')}-${worker.id}`,
        workerId: worker.id,
        detectedWorkerName: worker.name,
        month,
        year: YEAR,
        sourceType: 'demo_seed',
        documentPeriod: `${String(month).padStart(2, '0')}/${YEAR}`,
        inconsistentPeriod: false,
        totalDevengado,
        netSalary,
        salaryAmount: totalDevengado,
        socialSecurityAmount: money(totalCompanyCost - totalDevengado),
        totalCompanyCost,
        status: 'validated',
        confidence: 1,
        notes: 'Nómina ficticia para la demo pública.',
      })
    }

    expenses.push({
      id: `expense-${YEAR}-${String(month).padStart(2, '0')}-personnel`,
      month,
      year: YEAR,
      concept: 'NÓMINAS Y SEGURIDAD SOCIAL',
      amount: monthPersonnelCost,
      grossAmount: monthPersonnelCost,
      netAmount: monthPersonnelCost,
      vatAmount: 0,
      vatRate: 0,
      vatTreatment: 'no_vat',
      vatDeductible: false,
      vatConfidence: 1,
      category: 'personnel',
      subcategory: 'Coste empresa',
      bankName: 'Pagos laborales',
      observation: 'Suma mensual de los costes de empresa ficticios.',
      sourceSheet: 'DEMO 2026',
    })

    for (const worker of workers.filter(worker => worker.includeInHoursRatios)) {
      const totalHours = assignments
        .filter(item => item.month === month && item.workerId === worker.id)
        .reduce((sum, item) => sum + (item.hours ?? 0), 0)

      hoursLogs.push({
        id: `hours-${YEAR}-${String(month).padStart(2, '0')}-${worker.id}`,
        workerId: worker.id,
        detectedWorkerName: worker.name,
        month,
        year: YEAR,
        totalHours: oneDecimal(totalHours),
        weeklyHours: oneDecimal(totalHours / WEEKS_PER_MONTH),
        documentPeriod: `${String(month).padStart(2, '0')}/${YEAR}`,
        sourceFile: `horas-demo-${YEAR}-${String(month).padStart(2, '0')}.xlsx`,
        sourceType: 'demo_seed',
        status: 'validated',
        confidence: 1,
        inconsistentPeriod: false,
        notes: 'Total calculado desde las asignaciones ficticias, sin duplicados.',
      })
    }

    const addExpense = (suffix: string, data: Omit<Prisma.ExpenseCreateManyInput, 'id' | 'month' | 'year' | 'sourceSheet'>) => {
      expenses.push({ id: `expense-${YEAR}-${String(month).padStart(2, '0')}-${suffix}`, month, year: YEAR, sourceSheet: 'DEMO 2026', ...data })
    }

    addExpense('rent', { concept: 'ALQUILER LOCAL', amount: 1331, grossAmount: 1331, netAmount: 1100, vatAmount: 231, vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'fixed', subcategory: 'Alquiler', bankName: 'Inmuebles Demo S.L.' })
    addExpense('advisor', { concept: 'GESTORÍA', amount: 217.8, grossAmount: 217.8, netAmount: 180, vatAmount: 37.8, vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'fixed', subcategory: 'Asesoría', bankName: 'Gestión Clara S.L.' })
    addExpense('telecom', { concept: 'TELEFONÍA E INTERNET', amount: 96.8, grossAmount: 96.8, netAmount: 80, vatAmount: 16.8, vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'fixed', subcategory: 'Telecomunicaciones', bankName: 'Telecom Demo' })
    addExpense('software', { concept: 'SOFTWARE DE GESTIÓN', amount: 72.6, grossAmount: 72.6, netAmount: 60, vatAmount: 12.6, vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'fixed', subcategory: 'Software', bankName: 'Cloud Tools Europe' })
    addExpense('insurance', { concept: 'SEGURO RESPONSABILIDAD CIVIL', amount: 155, grossAmount: 155, netAmount: 155, vatAmount: 0, vatRate: 0, vatTreatment: 'no_vat', vatDeductible: false, vatConfidence: 1, category: 'fixed', subcategory: 'Seguros', bankName: 'Seguros Horizonte' })
    addExpense('bank-fees', { concept: 'COMISIONES BANCARIAS', amount: 24, grossAmount: 24, netAmount: 24, vatAmount: 0, vatRate: 0, vatTreatment: 'no_vat', vatDeductible: false, vatConfidence: 1, category: 'fixed', subcategory: 'Banco', bankName: 'Banco Demo' })

    const suppliesNet = money(440 + month * 8 + ([6, 7, 8, 12].includes(month) ? 90 : 0))
    addExpense('supplies', { concept: 'PRODUCTOS DE LIMPIEZA', amount: money(suppliesNet * 1.21), grossAmount: money(suppliesNet * 1.21), netAmount: suppliesNet, vatAmount: money(suppliesNet * 0.21), vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'variable', subcategory: 'Material', bankName: 'Suministros Profesionales S.L.' })

    const fuelNet = money(245 + (month % 4) * 18)
    addExpense('fuel', { concept: 'COMBUSTIBLE Y DESPLAZAMIENTOS', amount: money(fuelNet * 1.21), grossAmount: money(fuelNet * 1.21), netAmount: fuelNet, vatAmount: money(fuelNet * 0.21), vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'variable', subcategory: 'Movilidad', bankName: 'Estación Servicio Demo' })
    addExpense('windows', { concept: 'SERVICIO DE CRISTALES', amount: 423.5, grossAmount: 423.5, netAmount: 350, vatAmount: 73.5, vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'variable', subcategory: 'Servicio subcontratado', bankName: 'Cristales Expertos Autónomo', observation: 'Factura ficticia de profesional autónomo con IVA.' })

    if ([3, 6, 9, 12].includes(month)) {
      addExpense('prevention', { concept: 'PREVENCIÓN DE RIESGOS', amount: 290.4, grossAmount: 290.4, netAmount: 240, vatAmount: 50.4, vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'fixed', subcategory: 'Prevención', bankName: 'Prevención Segura S.L.' })
    }
    if ([3, 9].includes(month)) {
      addExpense('uniforms', { concept: 'UNIFORMES Y EPIS', amount: 544.5, grossAmount: 544.5, netAmount: 450, vatAmount: 94.5, vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'variable', subcategory: 'Vestuario', bankName: 'Vestuario Laboral S.L.' })
    }
    if ([5, 11].includes(month)) {
      addExpense('equipment', { concept: 'MAQUINARIA Y REPARACIONES', amount: 726, grossAmount: 726, netAmount: 600, vatAmount: 126, vatRate: 21, vatTreatment: 'includes_vat', vatDeductible: true, vatConfidence: 1, category: 'variable', subcategory: 'Equipamiento', bankName: 'Equipos Profesionales S.L.' })
    }
  }

  for (const paymentMonth of [4, 7, 10]) {
    const quarterMonths = [paymentMonth - 3, paymentMonth - 2, paymentMonth - 1]
    const vatOutput = invoices.filter(item => quarterMonths.includes(item.month ?? 0)).reduce((sum, item) => sum + (item.vatAmount ?? 0), 0)
    const vatInput = expenses.filter(item => quarterMonths.includes(item.month) && item.vatDeductible).reduce((sum, item) => sum + (item.vatAmount ?? 0), 0)
    const payrollDevengado = payrolls.filter(item => quarterMonths.includes(item.month)).reduce((sum, item) => sum + (item.totalDevengado ?? 0), 0)
    const quarterLabel = `T${(paymentMonth - 1) / 3}`

    expenses.push({
      id: `expense-${YEAR}-${String(paymentMonth).padStart(2, '0')}-model-303`,
      month: paymentMonth,
      year: YEAR,
      concept: 'MODELO 303',
      amount: money(Math.max(0, vatOutput - vatInput)),
      grossAmount: money(Math.max(0, vatOutput - vatInput)),
      netAmount: money(Math.max(0, vatOutput - vatInput)),
      vatAmount: 0,
      vatRate: 0,
      vatTreatment: 'tax_payment',
      vatDeductible: false,
      vatConfidence: 1,
      vatNotes: 'Pago trimestral de IVA. No es IVA soportado deducible.',
      category: 'taxes',
      subcategory: 'Modelo 303',
      bankName: 'Agencia Tributaria',
      observation: `${quarterLabel} ficticio calculado sobre el trimestre anterior.`,
      sourceSheet: 'DEMO 2026',
    })

    expenses.push({
      id: `expense-${YEAR}-${String(paymentMonth).padStart(2, '0')}-model-111`,
      month: paymentMonth,
      year: YEAR,
      concept: 'MODELO 111',
      amount: money(payrollDevengado * 0.1),
      grossAmount: money(payrollDevengado * 0.1),
      netAmount: money(payrollDevengado * 0.1),
      vatAmount: 0,
      vatRate: 0,
      vatTreatment: 'tax_payment',
      vatDeductible: false,
      vatConfidence: 1,
      vatNotes: 'Pago de retenciones. No es IVA soportado deducible.',
      category: 'taxes',
      subcategory: 'Modelo 111',
      bankName: 'Agencia Tributaria',
      observation: `${quarterLabel} ficticio calculado sobre el trimestre anterior.`,
      sourceSheet: 'DEMO 2026',
    })
  }

  await insertInChunks(invoices, chunk => prisma.invoice.createMany({ data: chunk }))
  await insertInChunks(assignments, chunk => prisma.workAssignment.createMany({ data: chunk }))
  await insertInChunks(payrolls, chunk => prisma.payroll.createMany({ data: chunk }))
  await insertInChunks(hoursLogs, chunk => prisma.hoursLog.createMany({ data: chunk }))
  await insertInChunks(expenses, chunk => prisma.expense.createMany({ data: chunk }))

  type BankEvent = {
    date: Date
    delta: number
    description: string
    counterparty?: string
    amount: number
    direction: string
    category: string
    subcategory?: string
    matchedEntityType: string
    matchedEntityId?: string
  }

  const bankTransactions: Prisma.BankTransactionCreateManyInput[] = []
  let runningBalance = 12500
  let bankSequence = 1

  for (let month = 1; month <= 12; month++) {
    const events: BankEvent[] = []

    for (const [clientIndex, client] of clients.entries()) {
      const invoice = invoices.find(item => item.month === month && item.clientId === client.id)!
      events.push({
        date: atNoonUtc(month, 7 + clientIndex),
        delta: invoice.totalAmount ?? 0,
        description: `COBRO FACTURA ${invoice.invoiceNumber}`,
        counterparty: client.name,
        amount: invoice.totalAmount ?? 0,
        direction: 'income',
        category: 'client_payment',
        subcategory: 'invoice',
        matchedEntityType: 'invoice',
        matchedEntityId: invoice.id,
      })
    }

    const monthExpenses = expenses.filter(item => item.month === month && item.category !== 'personnel')
    for (const [expenseIndex, expense] of monthExpenses.entries()) {
      events.push({
        date: atNoonUtc(month, 3 + (expenseIndex % 22)),
        delta: -expense.amount,
        description: `PAGO ${expense.concept}`,
        counterparty: expense.bankName ?? expense.concept,
        amount: expense.amount,
        direction: 'expense',
        category: expense.category,
        subcategory: expense.subcategory ?? undefined,
        matchedEntityType: expense.vatTreatment === 'tax_payment' ? 'tax_payment' : 'expense',
        matchedEntityId: expense.id,
      })
    }

    const monthPayrolls = payrolls.filter(item => item.month === month)
    for (const [payrollIndex, payroll] of monthPayrolls.entries()) {
      const worker = workers.find(item => item.id === payroll.workerId)!
      events.push({
        date: atNoonUtc(month, 27, payrollIndex),
        delta: -(payroll.totalCompanyCost ?? 0),
        description: `PAGO NÓMINA ${worker.name.toUpperCase()}`,
        counterparty: worker.name,
        amount: payroll.totalCompanyCost ?? 0,
        direction: 'expense',
        category: 'personnel',
        subcategory: 'payroll',
        matchedEntityType: 'payroll',
        matchedEntityId: payroll.id,
      })
    }

    if ([3, 9].includes(month)) {
      events.push({ date: atNoonUtc(month, 20), delta: -1500, description: 'TRASPASO A CUENTA DE RESERVA', counterparty: 'Cuenta propia', amount: 1500, direction: 'transfer', category: 'transfer', subcategory: 'internal', matchedEntityType: 'transfer' })
      events.push({ date: atNoonUtc(month, 21), delta: 1500, description: 'TRASPASO DESDE CUENTA DE RESERVA', counterparty: 'Cuenta propia', amount: 1500, direction: 'transfer', category: 'transfer', subcategory: 'internal', matchedEntityType: 'transfer' })
    }

    events.sort((a, b) => a.date.getTime() - b.date.getTime() || a.description.localeCompare(b.description))
    for (const event of events) {
      runningBalance = money(runningBalance + event.delta)
      bankTransactions.push({
        id: `bank-${YEAR}-${String(bankSequence).padStart(4, '0')}`,
        date: event.date,
        month,
        year: YEAR,
        description: event.description,
        counterparty: event.counterparty,
        amount: money(event.amount),
        direction: event.direction,
        balanceAfter: runningBalance,
        sourceFileId: 'extracto-demo-2026.pdf',
        rawText: 'Movimiento bancario sintético para portfolio.',
        category: event.category,
        subcategory: event.subcategory,
        status: 'matched',
        matchedEntityType: event.matchedEntityType,
        matchedEntityId: event.matchedEntityId,
        confidence: 1,
        notes: event.direction === 'transfer' ? 'Traspaso interno: no computa como ingreso ni gasto.' : 'Conciliación ficticia completa.',
      })
      bankSequence += 1
    }
  }

  await insertInChunks(bankTransactions, chunk => prisma.bankTransaction.createMany({ data: chunk }))

  const snapshots: Prisma.MonthlySnapshotCreateManyInput[] = []
  for (let month = 1; month <= 12; month++) {
    const monthInvoices = invoices.filter(item => item.month === month)
    const monthExpenses = expenses.filter(item => item.month === month)
    const incomeWithoutVat = money(monthInvoices.reduce((sum, item) => sum + (item.baseAmount ?? 0), 0))
    const vatAmount = money(monthInvoices.reduce((sum, item) => sum + (item.vatAmount ?? 0), 0))
    const incomeWithVat = money(monthInvoices.reduce((sum, item) => sum + (item.totalAmount ?? 0), 0))
    const personnelCost = money(monthExpenses.filter(item => item.category === 'personnel').reduce((sum, item) => sum + item.amount, 0))
    const fixedExpenses = money(monthExpenses.filter(item => item.category === 'fixed').reduce((sum, item) => sum + item.amount, 0))
    const variableExpenses = money(monthExpenses.filter(item => item.category === 'variable').reduce((sum, item) => sum + item.amount, 0))
    const taxes = money(monthExpenses.filter(item => item.category === 'taxes').reduce((sum, item) => sum + item.amount, 0))
    const totalExpenses = money(personnelCost + fixedExpenses + variableExpenses + taxes)
    const totalHours = oneDecimal(hoursLogs.filter(item => item.month === month).reduce((sum, item) => sum + (item.totalHours ?? 0), 0))

    snapshots.push({
      id: `snapshot-${YEAR}-${String(month).padStart(2, '0')}`,
      month,
      year: YEAR,
      incomeWithoutVat,
      vatAmount,
      incomeWithVat,
      totalExpenses,
      personnelCost,
      fixedExpenses,
      variableExpenses,
      taxes,
      grossMargin: money(incomeWithoutVat - personnelCost),
      estimatedResult: money(incomeWithoutVat - totalExpenses),
      totalHours,
      averageIncomePerHour: totalHours > 0 ? money(incomeWithoutVat / totalHours) : null,
      averageCostPerHour: totalHours > 0 ? money(personnelCost / totalHours) : null,
    })
  }

  await prisma.monthlySnapshot.createMany({ data: snapshots })
  await prisma.reviewItem.createMany({
    data: [
      { id: 'review-demo-vat', type: 'expense_category', title: 'IVA de servicio subcontratado revisado', description: 'Factura ficticia con IVA al 21% y tratamiento deducible.', status: 'resolved', resolutionAction: 'validated', resolutionNote: 'Regla contable comprobada.', resolvedAt: atNoonUtc(1, 31) },
      { id: 'review-demo-transfer', type: 'bank_transfer', title: 'Traspaso interno excluido del resultado', description: 'El movimiento no suma como ingreso ni como gasto.', status: 'resolved', resolutionAction: 'ignored_cashflow', resolutionNote: 'Clasificación correcta.', resolvedAt: atNoonUtc(3, 22) },
      { id: 'review-demo-hours', type: 'missing_hours', title: 'Cobertura anual de horas completada', description: 'Todos los clientes facturados tienen una asignación de horas.', status: 'resolved', resolutionAction: 'use_usual', resolutionNote: 'Pautas recurrentes aplicadas a los doce meses.', resolvedAt: atNoonUtc(12, 29) },
    ],
  })

  const annualBase = money(invoices.reduce((sum, item) => sum + (item.baseAmount ?? 0), 0))
  const annualTotal = money(invoices.reduce((sum, item) => sum + (item.totalAmount ?? 0), 0))
  const annualExpenses = money(expenses.reduce((sum, item) => sum + item.amount, 0))

  console.log(`Demo creada: ${clients.length} clientes, ${invoices.length} facturas y ${bankTransactions.length} movimientos bancarios.`)
  console.log(`Facturación anual: ${annualBase.toFixed(2)} EUR sin IVA / ${annualTotal.toFixed(2)} EUR con IVA.`)
  console.log(`Salidas anuales registradas: ${annualExpenses.toFixed(2)} EUR. Saldo final: ${runningBalance.toFixed(2)} EUR.`)
}

main()
  .catch(error => {
    console.error(error)
    process.exit(1)
  })
  .finally(async () => prisma.$disconnect())
