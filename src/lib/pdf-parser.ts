// Local PDF text extraction — no external API calls. Data stays 100% local.
// pdf-parse v1.1.1 required (v2 has breaking API changes).

export interface ParsedInvoice {
  invoiceNumber?: string
  // Legal invoice date (Fecha: field on PDF)
  date?: string           // ISO string
  issueMonth?: number
  issueYear?: number
  // Service period (month the work was actually done, detected from description)
  serviceMonth?: number
  serviceYear?: number
  servicePeriodSource?: string   // explicit_desc | date_in_desc | range_desc | fallback_issue | manual
  servicePeriodConfidence?: number
  needsPeriodReview?: boolean
  description?: string           // raw description text from PDF line items
  // Dashboard fields: month/year = service period (or issue date as last resort)
  month?: number
  year?: number
  // Financials
  clientName?: string
  baseAmount?: number
  vatAmount?: number
  totalAmount?: number
  confidence: number
  rawText?: string
  parseError?: string
}

export interface ParsedPayroll {
  workerName?: string
  month?: number
  year?: number
  salary?: number
  socialSecurity?: number
  totalCompanyCost?: number
  confidence: number
  rawText?: string
  parseError?: string
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function parseSpanishDate(raw: string): Date | null {
  const m = raw.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/)
  if (!m) return null
  const day = parseInt(m[1], 10)
  const month = parseInt(m[2], 10)
  let year = parseInt(m[3], 10)
  if (year < 100) year += 2000
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return new Date(Date.UTC(year, month - 1, day))
}

function parseEuroAmount(raw: string | undefined): number | undefined {
  if (!raw) return undefined
  const cleaned = raw
    .replace(/[€\s]/g, '')  // strip euro sign and spaces
    .replace(/\./g, '')           // remove thousands separator
    .replace(',', '.')            // decimal comma to point
  const val = parseFloat(cleaned)
  return isNaN(val) ? undefined : val
}

function extractEuro(text: string, patterns: RegExp[]): number | undefined {
  for (const p of patterns) {
    const m = text.match(p)
    if (m?.[1]) {
      const v = parseEuroAmount(m[1])
      if (v !== undefined && v > 0) return v
    }
  }
  return undefined
}

// ── Service period detection ──────────────────────────────────────────────────

// Month names in Spanish + Catalan.
// Keys are pre-normalised (no diacritics): marc = marc/marc, etc.
const MONTHS_MAP: Record<string, number> = {
  // Spanish
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
  // Catalan additions (NFD-normalised: marc = marc/marc, etc.; abril/octubre same as ES)
  gener: 1, febrer: 2, marc: 3,
  maig: 5, juny: 6, juliol: 7, agost: 8, setembre: 9,
  novembre: 11, desembre: 12,
}

// Regex alternation: longest-first prevents prefix shadowing (juliol before julio, etc.)
const MONTH_ALT = Object.keys(MONTHS_MAP)
  .sort((a, b) => b.length - a.length)
  .join('|')

// Normalise text before month detection.
// ORDER MATTERS: apostrophe normalisation must run BEFORE NFD decomposition
// because NFD would break the "d ́" sequence (space + combining acute)
// into something that no longer matches a simple apostrophe pattern.
function prepForMonths(text: string): string {
  return text
    // Step 1: normalise all apostrophe/quote variants to plain ASCII apostrophe
    .replace(/[‘‛’′«»]/g, "'") // curly quotes, guillemets, prime
    .replace(/[`´]/g, "'")                          // backtick, acute accent char
    .replace(/ ́/g, "'")    // SPACE + combining-acute (the "d ́abril" PDF glitch)
    .replace(/́/g, "'")     // any remaining standalone combining-acute
    // Step 2: lowercase, decompose, strip all combining diacritics (ç->c, etc.)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}

interface PeriodResult {
  month: number
  year: number
  source: string
  confidence: number
  needsReview: boolean
}

function detectServicePeriod(rawText: string, issueMonth: number, issueYear: number): PeriodResult | null {
  const norm = prepForMonths(rawText)
  const candidates: Array<{ month: number; weight: number; year?: number }> = []
  let m: RegExpExecArray | null

  // Weight 3: "mes [de/del/d'] MONTH [YEAR]" or bare "mes MONTH [YEAR]"
  // Use lookahead (?=[^a-z]|$) instead of \b — amounts attach directly: "febrero440,62€"
  // Make preposition optional — some invoices write "mes febrer" without "de"
  // Allow no space before year — "febrer2026137,53€" (year runs into amount)
  const mesDeRe = new RegExp(
    `mes\\s+(?:de\\s+|del?\\s+|d')?\\s*(${MONTH_ALT})(?=[^a-z]|$)(?:\\s*(20\\d{2})(?!\\d))?`,
    'g'
  )
  while ((m = mesDeRe.exec(norm)) !== null) {
    const mn = MONTHS_MAP[m[1]]
    if (mn) candidates.push({ month: mn, weight: 3, year: m[2] ? parseInt(m[2]) : undefined })
  }

  // Weight 2: "dia DD/MM" or "dies DD/MM" — explicit date in description
  // Lookahead allows "02" to match even when price follows immediately ("16/0219,06€")
  // by accepting: non-digit | end | 1-2 digits then decimal separator (price pattern)
  const diaRe = /\bdi(?:a|es)\s+\d{1,2}\/(\d{1,2})(?=\D|$|\d{1,2}[,\.])/g
  while ((m = diaRe.exec(norm)) !== null) {
    const mn = parseInt(m[1])
    if (mn >= 1 && mn <= 12) candidates.push({ month: mn, weight: 2 })
  }

  // Weight 1: "de MONTH" or "d'MONTH" — preposition before month name
  // Catches date ranges: "del 6 al 8 de marc", "del 2 al 8 d'abril"
  // Same lookahead fix for amounts running into month names
  const prepoRe = new RegExp(
    `\\bd(?:e\\s+|')\\s*(${MONTH_ALT})(?=[^a-z]|$)(?:\\s*(20\\d{2})(?!\\d))?`,
    'g'
  )
  while ((m = prepoRe.exec(norm)) !== null) {
    const mn = MONTHS_MAP[m[1]]
    if (mn) candidates.push({ month: mn, weight: 1, year: m[2] ? parseInt(m[2]) : undefined })
  }

  // Weight 2: "MONTH YEAR" directly — catches text where preposition runs into previous word
  // e.g. "mantenimentde maig 2026" — no \b before "de", so prepoRe misses it.
  // Negative lookbehind (?<![a-z]) ensures month isn't mid-word.
  const monthYearRe = new RegExp(
    `(?<![a-z])(${MONTH_ALT})\\s+(20\\d{2})(?=\\D|$|\\d{1,3}[,.])`,
    'g'
  )
  while ((m = monthYearRe.exec(norm)) !== null) {
    const mn = MONTHS_MAP[m[1]]
    if (mn) candidates.push({ month: mn, weight: 2, year: parseInt(m[2]) })
  }

  if (candidates.length === 0) return null

  // Aggregate weights per month
  const scores: Record<number, { total: number; year?: number }> = {}
  for (const c of candidates) {
    if (!scores[c.month]) scores[c.month] = { total: 0 }
    scores[c.month].total += c.weight
    if (c.year && !scores[c.month].year) scores[c.month].year = c.year
  }

  // Tie-breaking: prefer issueMonth-1 (NTE bills the previous month), then later month.
  const expectedServiceMonth = issueMonth === 1 ? 12 : issueMonth - 1
  const sorted = (Object.entries(scores) as Array<[string, { total: number; year?: number }]>)
    .sort(([ma, a], [mb, b]) => {
      if (b.total !== a.total) return b.total - a.total
      const aExp = parseInt(ma) === expectedServiceMonth ? 1 : 0
      const bExp = parseInt(mb) === expectedServiceMonth ? 1 : 0
      return bExp - aExp || parseInt(mb) - parseInt(ma)
    })

  const [bestMonthStr, bestData] = sorted[0]
  const serviceMonth = parseInt(bestMonthStr)
  const maxWeight = bestData.total

  // Year inference: NTE invoices always bill for the previous month.
  // If the description has an explicit year, use it.
  // Otherwise: serviceMonth <= issueMonth → same year; > issueMonth → previous year.
  let serviceYear: number
  if (bestData.year) {
    serviceYear = bestData.year
  } else if (serviceMonth <= issueMonth) {
    serviceYear = issueYear
  } else {
    serviceYear = issueYear - 1
  }

  // Source
  let source: string
  if (maxWeight >= 3) source = 'explicit_desc'
  else if (candidates.some(c => c.weight === 2)) source = 'date_in_desc'
  else source = 'range_desc'

  // Confidence
  let confidence: number
  if (maxWeight >= 3) confidence = 0.95
  else if (maxWeight >= 2) confidence = 0.80
  else if (maxWeight >= 1.5) confidence = 0.65
  else confidence = 0.50

  // needsReview: competing months with similar scores, or gap > 3 months
  const secondTotal = sorted[1]?.[1].total ?? 0
  const monthConflict = sorted.length > 1 && secondTotal >= maxWeight * 0.7
  let monthGap = issueMonth - serviceMonth
  if (monthGap < 0) monthGap += 12
  const largeGap = monthGap > 3

  return { month: serviceMonth, year: serviceYear, source, confidence, needsReview: monthConflict || largeGap }
}

// Extract description text from between the table header row and the Subtotal line
function extractDescription(text: string): string {
  const m1 = text.match(/IMPUESTO\s+%\s*Total\s*\n?([\s\S]{1,600}?)Subtotal/i)
  if (m1) return m1[1].trim().slice(0, 400)
  const m2 = text.match(/(?:Concepto|Descripci[oó]n)[^\n]*\n([\s\S]{1,600}?)(?:Subtotal|Base\s*Imponible)/i)
  if (m2) return m2[1].trim().slice(0, 400)
  return text.slice(0, 400)
}

// ── Main parse functions ──────────────────────────────────────────────────────

export async function parseInvoicePDF(buffer: Buffer): Promise<ParsedInvoice> {
  let text = ''
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const pdfParse = require('pdf-parse')
    if (typeof pdfParse !== 'function') {
      throw new Error('pdf-parse module did not export a function — ensure version 1.1.1 is installed (npm install pdf-parse@1.1.1)')
    }
    const result = await pdfParse(buffer)
    text = result.text ?? ''
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { confidence: 0, rawText: '', parseError: `PDF extraction failed: ${msg}` }
  }

  const result: ParsedInvoice = { confidence: 0, rawText: text }

  // Invoice number — "Factura Nº:220971"
  const numMatch = text.match(/Factura\s*N[oº°]?[:\s]*(\d{5,8})/i)
    ?? text.match(/N[oº°]\s*[Ff]actura[:\s]*(\d{5,8})/i)
    ?? text.match(/Factura[:\s#]+([A-Z0-9\-\/]{4,20})/i)
  if (numMatch) result.invoiceNumber = numMatch[1].trim()

  // Issue date (Fecha: field)
  const dateMatch = text.match(/Fecha[:\s]*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/i)
  if (dateMatch) {
    const parsed = parseSpanishDate(dateMatch[1])
    if (parsed) {
      result.date = parsed.toISOString()
      result.issueMonth = parsed.getUTCMonth() + 1
      result.issueYear = parsed.getUTCFullYear()
    }
  }

  // Client name — "Facturar a:\nVALCA HOME SL\n..."
  const clientSectionMatch = text.match(/Facturar\s+a:\s*\n([^\n]{2,80})/)
  if (clientSectionMatch) {
    const raw = clientSectionMatch[1].trim()
    if (!/^\d/.test(raw) && !/^[A-Z0-9]{8,10}$/.test(raw)) {
      result.clientName = raw.replace(/\s+/g, ' ').trim()
    }
  }

  // Amounts — NTE format: "Subtotal807,31€" / "IVA(21%)169,54€" / "Saldo a pagar976,85€"
  result.baseAmount = extractEuro(text, [
    /Subtotal([\d\.,]+)€/,
    /Base\s*[Ii]mponible[:\s]*([\d\.,]+)€?/,
    /Neto[:\s]*([\d\.,]+)€?/,
  ])
  result.vatAmount = extractEuro(text, [
    /IVA\(21%\)([\d\.,]+)€/,
    /IVA\s*\(?\s*21\s*%\s*\)?\s*[:\s]*([\d\.,]+)€?/i,
    /Cuota\s+IVA[:\s]*([\d\.,]+)€?/i,
  ])
  result.totalAmount = extractEuro(text, [
    /Saldo\s+a\s+pagar\s*([\d\.,]+)€?/i,
    /\nTotal\s*([\d\.,]+)€/,
    /^Total\s*([\d\.,]+)€/m,
  ])
  if (result.baseAmount && result.vatAmount && !result.totalAmount) {
    result.totalAmount = Math.round((result.baseAmount + result.vatAmount) * 100) / 100
  }
  if (result.baseAmount && result.totalAmount && !result.vatAmount) {
    result.vatAmount = Math.round((result.totalAmount - result.baseAmount) * 100) / 100
  }

  // Service period detection from line-item description
  result.description = extractDescription(text)

  if (result.issueMonth && result.issueYear) {
    const periodResult = detectServicePeriod(result.description, result.issueMonth, result.issueYear)
    if (periodResult) {
      result.serviceMonth = periodResult.month
      result.serviceYear = periodResult.year
      result.servicePeriodSource = periodResult.source
      result.servicePeriodConfidence = periodResult.confidence
      result.needsPeriodReview = periodResult.needsReview
    } else {
      // No period detected: fall back to issue date, flag for review
      result.serviceMonth = result.issueMonth
      result.serviceYear = result.issueYear
      result.servicePeriodSource = 'fallback_issue'
      result.servicePeriodConfidence = 0.3
      result.needsPeriodReview = true
    }
  }

  // Dashboard uses service period (or issue date as last resort)
  result.month = result.serviceMonth ?? result.issueMonth
  result.year = result.serviceYear ?? result.issueYear

  // Overall confidence
  let conf = 0
  if (result.invoiceNumber) conf += 0.2
  if (result.month && result.year) conf += 0.25
  if (result.clientName) conf += 0.2
  if (result.baseAmount) conf += 0.2
  if (result.totalAmount) conf += 0.15
  result.confidence = Math.min(conf, 1)

  return result
}

export async function parsePayrollPDF(buffer: Buffer): Promise<ParsedPayroll> {
  let text = ''
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const pdfParse = require('pdf-parse')
    if (typeof pdfParse !== 'function') {
      throw new Error('pdf-parse module did not export a function')
    }
    const result = await pdfParse(buffer)
    text = result.text ?? ''
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return { confidence: 0, rawText: '', parseError: `PDF extraction failed: ${msg}` }
  }

  const result: ParsedPayroll = { confidence: 0, rawText: text }

  const nameMatch = text.match(/(?:Trabajador|Empleado|Nombre del trabajador|Nombre)[:\s]+([A-ZÁÉÍÓÚÑ][a-záéíóúñA-ZÁÉÍÓÚÑ\s]+?)(?:\n|DNI|NIF|\d)/i)
  if (nameMatch) result.workerName = nameMatch[1].trim()

  const monthMap: Record<string, number> = {
    enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
    julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
  }
  const lowerText = text.toLowerCase()
  for (const [name, num] of Object.entries(monthMap)) {
    if (lowerText.includes(name)) { result.month = num; break }
  }

  const dateMatch = text.match(/(?:Per[ií]odo|Mes)[:\s]*(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/i)
  if (dateMatch) {
    const d = parseSpanishDate(`${dateMatch[1]}/${dateMatch[2]}/${dateMatch[3]}`)
    if (d) { result.month = d.getUTCMonth() + 1; result.year = d.getUTCFullYear() }
  }

  if (!result.year) {
    const yearMatch = text.match(/20(\d{2})/)
    if (yearMatch) result.year = 2000 + parseInt(yearMatch[1], 10)
  }

  result.salary = extractEuro(text, [
    /Total\s+devengos[:\s]*([\d\.,]+)€?/i,
    /Salario\s+(?:base|bruto)[:\s]*([\d\.,]+)€?/i,
  ])
  result.socialSecurity = extractEuro(text, [
    /Seguridad\s+Social\s+(?:empresa|a\s+cargo)[:\s]*([\d\.,]+)€?/i,
    /Cuota\s+patronal[:\s]*([\d\.,]+)€?/i,
  ])
  result.totalCompanyCost = extractEuro(text, [
    /(?:Coste|Costo)\s+(?:total\s+)?empresa[:\s]*([\d\.,]+)€?/i,
    /Total\s+coste\s+empresa[:\s]*([\d\.,]+)€?/i,
    /Total\s+a\s+pagar[:\s]*([\d\.,]+)€?/i,
  ])

  let conf = 0
  if (result.workerName) conf += 0.3
  if (result.month) conf += 0.2
  if (result.year) conf += 0.1
  if (result.salary) conf += 0.2
  if (result.totalCompanyCost) conf += 0.2
  result.confidence = Math.min(conf, 1)

  return result
}
