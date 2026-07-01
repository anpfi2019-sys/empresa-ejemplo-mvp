import * as XLSX from 'xlsx'

export interface ParsedExpense {
  month: number
  year: number
  concept: string
  amount: number
  category: 'personnel' | 'fixed' | 'variable' | 'taxes'
  subcategory: string
  bankName?: string
  observation?: string
  sourceSheet: string
}

export interface ParsedClientRow {
  name: string
  baseAmount: number
  vatAmount: number
  totalAmount: number
  isBlack: boolean
}

export interface ParsedHorasRow {
  clientName: string
  baseAmount: number
  weeklyHours: number
  monthlyHours: number
  workerName: string
  incomePerHour: number
  isBlack: boolean
}

export interface ParsedPayrollRow {
  workerName: string
  monthlyHours: number
  totalCompanyCost: number
  costPerHour: number
}

const MONTH_MAP: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}

const CATEGORY_MAP: Record<string, 'personnel' | 'fixed' | 'variable' | 'taxes'> = {
  'SEGURIDAD SOCIAL': 'personnel',
  'NÓMINAS': 'personnel',
  'NOMINAS': 'personnel',
  'ADELANTO NOMINAS': 'personnel',
  'RENTING': 'fixed',
  'GESTORIA': 'fixed',
  'GESTORÍA': 'fixed',
  'LIQUIDACIÓN CUENTA CRÉDITO': 'fixed',
  'ORANGE MOVIL': 'fixed',
  'ORANGE MÓVIL': 'fixed',
  'SEGURO RESPONSABILIDAD CIVIL': 'fixed',
  'OVH (DOMINIO)': 'fixed',
  'OVH': 'fixed',
  'RIESGOS LABORALES': 'fixed',
  'TARJETA CREDITO': 'variable',
  'TARJETA CRÉDITO': 'variable',
  'PEAJES': 'variable',
  'COMISION COBRO CLIENTES': 'variable',
  'COMISIÓN COBRO CLIENTES': 'variable',
  'PRODUCTOS LEP': 'variable',
  'RETIRADAS DE CAJERO': 'variable',
  'RETIRADA DE CAJERO': 'variable',
  'LIMPIEZA CRISTALES': 'variable',
  'PRODUCTOS DE LIMPIEZA': 'variable',
  'MODELO 303': 'taxes',
  'MODELO 111': 'taxes',
}

function guessCategory(concept: string): 'personnel' | 'fixed' | 'variable' | 'taxes' {
  const upper = concept.toUpperCase().trim()
  return CATEGORY_MAP[upper] ?? 'variable'
}

export function parseContabilidadExcel(buffer: Buffer): {
  expenses: ParsedExpense[]
  year: number
  months: number[]
} {
  const wb = XLSX.read(buffer, { type: 'buffer' })
  const expenses: ParsedExpense[] = []
  const monthsSet = new Set<number>()
  let year = new Date().getFullYear()

  // Parse RESUMEN sheet
  const resumeSheet = wb.Sheets['RESUMEN']
  if (resumeSheet) {
    const rows = XLSX.utils.sheet_to_json<any[]>(resumeSheet, { header: 1, defval: '' })

    // Row 0 has the year
    if (rows[0] && typeof rows[0][0] === 'number' && rows[0][0] > 2000) {
      year = rows[0][0]
    }

    // Row 1 has headers: Categoría, ENERO, FEBRERO, ...
    const headerRow = rows[1]
    const monthColumns: { col: number; month: number }[] = []
    if (headerRow) {
      headerRow.forEach((cell: any, i: number) => {
        const monthNum = MONTH_MAP[String(cell).toLowerCase().trim()]
        if (monthNum) monthColumns.push({ col: i, month: monthNum })
      })
    }

    let currentCategory: 'personnel' | 'fixed' | 'variable' | 'taxes' = 'variable'

    rows.slice(2).forEach((row: any[]) => {
      const concept = String(row[0] ?? '').trim()
      if (!concept) return

      const upperConcept = concept.toUpperCase()
      if (upperConcept === 'GASTO DE PERSONAL') { currentCategory = 'personnel'; return }
      if (upperConcept === 'GASTOS FIJOS') { currentCategory = 'fixed'; return }
      if (upperConcept === 'GASTOS VARIABLES') { currentCategory = 'variable'; return }
      if (upperConcept === 'IMPUESTOS') { currentCategory = 'taxes'; return }

      monthColumns.forEach(({ col, month }) => {
        const val = row[col]
        const amount = typeof val === 'number' ? val : parseFloat(String(val).replace(',', '.')) || 0
        if (amount === 0) return
        monthsSet.add(month)
        expenses.push({
          month,
          year,
          concept,
          amount,
          category: CATEGORY_MAP[upperConcept] ?? currentCategory,
          subcategory: concept,
          sourceSheet: 'RESUMEN',
        })
      })
    })
  }

  // Parse DETALLE sheet — enrich RESUMEN expenses with bank names/observations
  const detalleSheet = wb.Sheets['DETALLE']
  if (detalleSheet) {
    const rows = XLSX.utils.sheet_to_json<any[]>(detalleSheet, { header: 1, defval: '' })

    // Find header row dynamically (contains "Mes", "Concepto", "Valor")
    let headerRowIdx = 0
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const cells = rows[i].map((c: any) => String(c).toUpperCase().trim())
      if (cells.includes('MES') && cells.includes('CONCEPTO') && cells.includes('VALOR')) {
        headerRowIdx = i
        break
      }
    }

    let inNominasDetail = false

    rows.slice(headerRowIdx + 1).forEach((row: any[]) => {
      const col0 = String(row[0] ?? '').trim()
      const col1 = String(row[1] ?? '').trim()

      // Section headers: capitalized or ALL-CAPS month name in col0 with empty col1
      // (e.g. "ENERO", "FEBRERO", "Marzo"). Lowercase month names ("enero", "febrero")
      // are data rows with empty concept — NOT section headers.
      if (col0 && !col1 && MONTH_MAP[col0.toLowerCase()] && col0[0] === col0[0].toUpperCase()) {
        inNominasDetail = false
        return
      }
      // Section headers: empty col0 with month name in col1, empty col2 (Abril, Mayo)
      if (!col0 && col1 && MONTH_MAP[col1.toLowerCase()] && !String(row[2] ?? '').trim()) {
        inNominasDetail = false
        return
      }

      // "nominas detalladas" marker — skip individual payroll breakdown rows
      if (col0.toLowerCase().includes('nominas detalladas')) {
        inNominasDetail = true
        return
      }

      if (inNominasDetail) return

      const mesRaw = col0.toLowerCase()
      const month = MONTH_MAP[mesRaw]
      if (!month) return
      const concept = col1
      if (!concept) return
      const amount = typeof row[2] === 'number' ? row[2] : parseFloat(String(row[2]).replace(',', '.')) || 0
      const bankName = String(row[3] ?? '').trim() || undefined
      const observation = String(row[4] ?? '').trim() || undefined

      // Find matching RESUMEN expense to enrich
      const existing = expenses.find(
        e => e.month === month && e.concept.toUpperCase() === concept.toUpperCase()
      )
      if (existing) {
        if (bankName) existing.bankName = bankName
        if (observation) existing.observation = observation
      } else if (amount > 0) {
        // Add expense from DETALLE if not in RESUMEN (e.g. RIESGOS LABORALES in months it wasn't in RESUMEN)
        monthsSet.add(month)
        expenses.push({
          month,
          year,
          concept,
          amount,
          category: guessCategory(concept),
          subcategory: concept,
          bankName,
          observation,
          sourceSheet: 'DETALLE',
        })
      }
    })
  }

  return { expenses, year, months: Array.from(monthsSet).sort((a, b) => a - b) }
}

/**
 * Parse NOMINAS ENERO (or similar) sheet — returns worker total hours and company cost.
 * Used to create HoursLog records.
 */
export function parseNominasSheet(buffer: Buffer, sheetName: string): ParsedPayrollRow[] {
  const wb = XLSX.read(buffer, { type: 'buffer' })
  const sheet = wb.Sheets[sheetName]
  if (!sheet) return []

  const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' })
  const results: ParsedPayrollRow[] = []

  // Find header row: NOMBRE, HORAS MENSUALES, SUELDO + GASTO EMPRESA, GASTO/HORA
  let dataStart = 3
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cells = rows[i].map((c: any) => String(c).toUpperCase().trim())
    if (cells.some(c => c.includes('HORAS MENSUALES')) && cells.some(c => c.includes('NOMBRE'))) {
      dataStart = i + 1
      break
    }
  }

  for (let i = dataStart; i < rows.length; i++) {
    const row = rows[i]
    const workerName = String(row[0] ?? '').trim()
    if (!workerName || workerName.toUpperCase().includes('TOTAL') || workerName.toUpperCase().includes('GASTO')) break
    const monthlyHours = typeof row[1] === 'number' ? row[1] : parseFloat(String(row[1]).replace(',', '.')) || 0
    const totalCompanyCost = typeof row[2] === 'number' ? row[2] : parseFloat(String(row[2]).replace(',', '.')) || 0
    const costPerHour = typeof row[3] === 'number' ? row[3] : parseFloat(String(row[3]).replace(',', '.')) || 0
    if (monthlyHours > 0) {
      results.push({ workerName, monthlyHours, totalCompanyCost, costPerHour })
    }
  }

  return results
}

/**
 * Parse HORAS ENERO (or similar) sheet — returns client→worker→hours assignments.
 * Used to create WorkAssignment records.
 */
export function parseHorasSheet(buffer: Buffer, sheetName: string): {
  assignments: ParsedHorasRow[]
  month: number
  year: number
} {
  const wb = XLSX.read(buffer, { type: 'buffer' })
  const sheet = wb.Sheets[sheetName]
  if (!sheet) return { assignments: [], month: 1, year: new Date().getFullYear() }

  const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' })
  const assignments: ParsedHorasRow[] = []
  let month = 1

  // Row 0: MES: [month name]
  if (rows[0]) {
    const mesStr = String(rows[0][1] ?? '').toLowerCase().trim()
    month = MONTH_MAP[mesStr] ?? 1
  }

  // Find header row: NOMBRE, FACTURADO (SIN IVA), HORAS SEMANALES, HORAS MENSUALES, LIMPIADORA
  let dataStart = 3
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const cells = rows[i].map((c: any) => String(c).toUpperCase().trim())
    if (cells.some(c => c.includes('LIMPIADORA')) && cells.some(c => c.includes('NOMBRE'))) {
      dataStart = i + 1
      break
    }
  }

  for (let i = dataStart; i < rows.length; i++) {
    const row = rows[i]
    const clientName = String(row[0] ?? '').trim()
    if (!clientName || clientName.toUpperCase() === 'TOTAL') continue

    const baseAmount = typeof row[1] === 'number' ? row[1] : 0
    const weeklyHours = typeof row[2] === 'number' ? row[2] : parseFloat(String(row[2]).replace(',', '.')) || 0
    const monthlyHours = typeof row[3] === 'number' ? row[3] : parseFloat(String(row[3]).replace(',', '.')) || 0
    const workerName = String(row[4] ?? '').trim()
    const incomePerHour = typeof row[5] === 'number' ? row[5] : 0

    if (workerName && monthlyHours > 0) {
      assignments.push({ clientName, baseAmount, weeklyHours, monthlyHours, workerName, incomePerHour, isBlack: false })
    }
  }

  return { assignments, month, year: new Date().getFullYear() }
}

export function parseClientesSheet(buffer: Buffer, sheetName?: string): {
  clients: ParsedClientRow[]
  month: number
  year: number
} {
  const wb = XLSX.read(buffer, { type: 'buffer' })
  const sheet = sheetName ? wb.Sheets[sheetName] : Object.values(wb.Sheets)[0]
  if (!sheet) return { clients: [], month: 1, year: new Date().getFullYear() }

  const rows = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1, defval: '' })
  const clients: ParsedClientRow[] = []
  let month = 1

  const mesRow = rows[0]
  if (mesRow) {
    const mesStr = String(mesRow[1] ?? '').toLowerCase().trim()
    month = MONTH_MAP[mesStr] ?? 1
  }

  let isBlackSection = false
  rows.slice(1).forEach((row: any[]) => {
    if (String(row[0]).toUpperCase().includes('EN NEGRO')) { isBlackSection = true; return }
    if (String(row[0]).toUpperCase() === 'TOTAL') return
    if (String(row[0]).toUpperCase() === 'NOMBRE') return

    const name = String(row[0] ?? '').trim()
    if (!name) return
    const baseAmount = typeof row[1] === 'number' ? row[1] : 0
    const vatAmount = typeof row[2] === 'number' ? row[2] : 0
    const totalAmount = typeof row[3] === 'number' ? row[3] : 0

    if (baseAmount > 0) {
      clients.push({ name, baseAmount, vatAmount, totalAmount, isBlack: isBlackSection })
    }

    // Right side columns (EN NEGRO section)
    const name2 = String(row[6] ?? '').trim()
    const base2 = typeof row[7] === 'number' ? row[7] : 0
    const vat2 = typeof row[8] === 'number' ? row[8] : 0
    const total2 = typeof row[9] === 'number' ? row[9] : 0
    if (name2 && name2 !== 'NOMBRE' && name2 !== 'TOTAL' && name2 !== 'EN NEGRO' && base2 >= 0) {
      clients.push({ name: name2, baseAmount: base2, vatAmount: vat2, totalAmount: total2 || base2, isBlack: true })
    }
  })

  return { clients, month, year: new Date().getFullYear() }
}
