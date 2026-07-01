// Bank statement PDF parser for the service-company dashboard.
// Real format (pdf-parse output) per movement, with VARIABLE line order:
//   <concept>            e.g. "nomina Laura"  (may also carry the amount inline)
//   <date>               "31 May 2026" | "30 Abr 2026" | "02/01/2026" | "02/01/26"
//   [<counterparty>]     e.g. "Laura Martin" / "Q2827003A001" / "B66770728004 +"
//   <amount> €           " 800,00 €"  (the € may sit on its own next line)
//   +                    separator (own line, or suffixed to counterparty/amount)
//   <balance>            running account balance — DO NOT import as a movement
//   €
//
// Anchor on the DATE line (exactly one per movement). The "+" splits amount-side
// from balance-side. The balance after "+" is ignored as a movement.

export interface ParsedBankTransaction {
  date: Date | null
  month: number
  year: number
  description: string
  counterparty: string | null
  amount: number
  direction: 'income' | 'expense' | 'transfer' | 'unknown'
  balanceAfter: number | null
  rawText: string
  category: string | null
  subcategory: string | null
  matchedEntityType: string | null
  status: string
}

export interface BankParseSummary {
  totalDetected: number
  byMonth: Record<number, number>
  income: number
  expense: number
  transfers: number
  unknown: number
  discardedLines: number
}

const MONTH_TOKENS: Record<string, number> = {
  ene: 1, enero: 1, jan: 1, january: 1,
  feb: 2, febrero: 2, february: 2,
  mar: 3, marzo: 3, march: 3,
  abr: 4, abril: 4, apr: 4, april: 4,
  may: 5, mayo: 5,
  jun: 6, junio: 6, june: 6,
  jul: 7, julio: 7, july: 7,
  ago: 8, agosto: 8, aug: 8, august: 8,
  sep: 9, sept: 9, septiembre: 9, september: 9,
  oct: 10, octubre: 10, october: 10,
  nov: 11, noviembre: 11, november: 11,
  dic: 12, diciembre: 12, dec: 12, december: 12,
}

const MONEY = /\d{1,3}(?:\.\d{3})*,\d{2}/g
const MONEY_ONLY = /^\s*\d{1,3}(?:\.\d{3})*,\d{2}\s*€?\s*$/

function parseEsNumber(s: string): number {
  return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0
}

function extractMoney(str: string): number[] {
  const out: number[] = []
  const matches = str.match(MONEY)
  if (matches) for (const m of matches) out.push(parseEsNumber(m))
  return out
}

interface ParsedDate { day: number; month: number; year: number }

function parseDateLine(line: string): ParsedDate | null {
  const t = line.trim()
  // DD/MM/YYYY or DD/MM/YY
  let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/)
  if (m) {
    const year = parseInt(m[3]) < 100 ? 2000 + parseInt(m[3]) : parseInt(m[3])
    const month = parseInt(m[2])
    if (month >= 1 && month <= 12) return { day: parseInt(m[1]), month, year }
    return null
  }
  // D Mon YYYY  (Spanish abbrev/full, English abbrev) — month token, optional trailing dot
  m = t.match(/^(\d{1,2})\s+([A-Za-zÁÉÍÓÚáéíóúñ.]{3,12})\.?\s+(\d{4})$/)
  if (m) {
    const tok = m[2].toLowerCase().replace(/\.$/, '')
    const month = MONTH_TOKENS[tok]
    if (month) return { day: parseInt(m[1]), month, year: parseInt(m[3]) }
  }
  return null
}

// Description → classification. TRASPASO is a transfer (neither income nor
// expense). FATIR / TRANSF. A SU FAVOR are incoming payments. PROMO 2016 DISTR.
// is a products/material supplier expense.
function classify(desc: string): {
  direction: ParsedBankTransaction['direction']
  category: string | null
  subcategory: string | null
  matchedEntityType: string | null
  status: string
} {
  const d = desc.toUpperCase()
  const expense = (subcategory: string, matchedEntityType = 'expense') =>
    ({ direction: 'expense' as const, category: 'expense', subcategory, matchedEntityType, status: 'imported' })

  if (/TRASPASO/.test(d))
    return { direction: 'transfer', category: 'transfer', subcategory: 'internal', matchedEntityType: 'transfer', status: 'needs_review' }
  if (/FATIR|TRANSF\.?\s*A\s*SU\s*FAVOR/.test(d))
    return { direction: 'income', category: 'income', subcategory: 'cobro_cliente', matchedEntityType: 'invoice', status: 'imported' }
  if (/PROMO\s*2016/.test(d))
    return { direction: 'expense', category: 'expense', subcategory: 'productos_material', matchedEntityType: 'expense', status: 'imported' }
  if (/I\.?V\.?A\.?\s*MODELO\s*303|MODELO\s*303/.test(d))
    return { direction: 'expense', category: 'tax', subcategory: 'modelo_303', matchedEntityType: 'tax_payment', status: 'imported' }
  if (/I\.?R\.?P\.?F|MOD\.?\s*111|MODELO\s*111/.test(d))
    return { direction: 'expense', category: 'tax', subcategory: 'modelo_111', matchedEntityType: 'tax_payment', status: 'imported' }
  if (/NOMINA|NÓMINA/.test(d))
    return { direction: 'expense', category: 'expense', subcategory: 'payroll', matchedEntityType: 'payroll', status: 'imported' }
  if (/TGSS|COTIZACION|SEGURIDAD\s*SOCIAL/.test(d)) return expense('seguridad_social')
  if (/ORANGE/.test(d)) return expense('fixed')
  if (/CAIXARENTING|RENTING/.test(d)) return expense('fixed')
  if (/DESNOU|ASSES\.?\s*GEST|GESTOR/.test(d)) return expense('fixed')
  if (/PREVENCICAT|RIESGOS/.test(d)) return expense('fixed')
  if (/MAPFRE|SEGURO/.test(d)) return expense('fixed')
  if (/PR\.?FA|LIQUIDACION\s*CTA|COMISION|COMISIÓN/.test(d)) return expense('bank_fee', 'bank_fee')
  if (/REINT\.?\s*CAJERO|CAJERO|VIA\s*T|PEAJE|V\.?NEGOCIOS/.test(d)) return expense('variable')
  if (/LEP\s*S\.?L|PRODUCTOS/.test(d)) return expense('variable')

  return { direction: 'unknown', category: null, subcategory: null, matchedEntityType: null, status: 'needs_review' }
}

export function parseBankPdfText(rawText: string, defaultYear = 2026): {
  transactions: ParsedBankTransaction[]
  summary: BankParseSummary
} {
  const allLines = rawText.split('\n').map(l => l.trim())
  let discardedLines = 0

  // Drop empty lines, the document title, and standalone month-section headers
  // ("Mayo", "Abril", …) so they never pollute concept/body extraction.
  const lines: string[] = []
  for (const l of allLines) {
    if (!l) continue
    const low = l.toLowerCase().replace(/\.$/, '')
    if (/ingresos y gastos nte/i.test(l)) { discardedLines++; continue }
    if (MONTH_TOKENS[low] !== undefined && !/\d/.test(l)) { discardedLines++; continue } // section header
    lines.push(l)
  }

  // Index every date line — one per movement.
  const dateIdx: number[] = []
  const dates: ParsedDate[] = []
  for (let i = 0; i < lines.length; i++) {
    const d = parseDateLine(lines[i])
    if (d) { dateIdx.push(i); dates.push(d) }
  }

  const transactions: ParsedBankTransaction[] = []

  for (let k = 0; k < dateIdx.length; k++) {
    const di = dateIdx[k]
    const { day, month, year } = dates[k]

    // Concept = the line immediately before the date (skip if it's a money/€/+/date tail).
    let conceptRaw = ''
    if (di - 1 >= 0) {
      const prev = lines[di - 1]
      if (prev !== '+' && prev !== '€' && !MONEY_ONLY.test(prev) && !parseDateLine(prev)) {
        conceptRaw = prev
      }
    }

    // Body = lines after this date up to (but excluding) the NEXT movement's concept.
    const nextDi = k + 1 < dateIdx.length ? dateIdx[k + 1] : lines.length + 1
    const bodyEnd = k + 1 < dateIdx.length ? nextDi - 1 : lines.length // exclude next concept
    const body = lines.slice(di + 1, bodyEnd)

    // The "+" separates the movement amount (before) from the running balance (after).
    const plusIdx = body.findIndex(l => l === '+' || /\+\s*$/.test(l))
    const noPlus = plusIdx < 0

    // Amount = money at/before the "+", INCLUDING the pre-"+" text of the plus line
    // itself (handles "132,42 € +"). When there is no "+" at all (pdf-parse dropped/
    // relocated it), take the FIRST money token — the movement precedes the balance —
    // so the running balance is NEVER imported as the amount.
    let amount = 0
    if (!noPlus) {
      const cand: number[] = []
      for (const l of body.slice(0, plusIdx)) cand.push(...extractMoney(l))
      cand.push(...extractMoney(body[plusIdx].replace(/\+\s*$/, '')))
      if (cand.length) amount = cand[cand.length - 1]
      else {
        const c = extractMoney(conceptRaw)
        if (c.length) amount = c[c.length - 1]
      }
    } else {
      const cand: number[] = []
      for (const l of body) cand.push(...extractMoney(l))
      if (cand.length) amount = cand[0]
      else {
        const c = extractMoney(conceptRaw)
        if (c.length) amount = c[0]
      }
    }

    // Balance: first money token after "+". Ignored as a movement (stored only).
    let balanceAfter: number | null = null
    if (!noPlus) {
      for (const l of body.slice(plusIdx + 1)) {
        const b = extractMoney(l)
        if (b.length) { balanceAfter = b[0]; break }
      }
      discardedLines++ // the balance line is intentionally not a movement
    }

    // Counterparty: descriptive lines before/at "+", excluding amount/€/"+".
    const cpParts: string[] = []
    const cpScan = plusIdx >= 0 ? body.slice(0, plusIdx + 1) : body
    for (let bi = 0; bi < cpScan.length; bi++) {
      let l = cpScan[bi]
      if (l === '+') continue
      l = l.replace(/\+\s*$/, '').trim()
      if (!l || l === '€' || MONEY_ONLY.test(l)) continue
      const leftover = l.replace(MONEY, '').replace(/€/g, '').trim()
      if (leftover) cpParts.push(leftover)
    }
    const counterparty = cpParts.join(' ').trim() || null

    // Description = concept without any trailing inline amount.
    const description = (conceptRaw || counterparty || '')
      .replace(/\s*\d{1,3}(?:\.\d{3})*,\d{2}\s*€?\s*$/, '')
      .trim()

    if (!description || amount <= 0) continue // parse miss — skip, do not invent

    const cls = classify(description)
    transactions.push({
      date: new Date(Date.UTC(year, month - 1, day)),
      month, year,
      description,
      counterparty,
      amount,
      direction: cls.direction,
      balanceAfter,
      rawText: [conceptRaw, ...body].join(' | ').slice(0, 500),
      category: cls.category,
      subcategory: cls.subcategory,
      matchedEntityType: cls.matchedEntityType,
      // No "+" found → ambiguous structure; surface for manual review rather than trust it.
      status: noPlus ? 'needs_review' : cls.status,
    })
  }

  // Summary
  const byMonth: Record<number, number> = {}
  let income = 0, expense = 0, transfers = 0, unknown = 0
  for (const t of transactions) {
    byMonth[t.month] = (byMonth[t.month] ?? 0) + 1
    if (t.direction === 'income') income++
    else if (t.direction === 'expense') expense++
    else if (t.direction === 'transfer') transfers++
    else unknown++
  }

  return {
    transactions,
    summary: { totalDetected: transactions.length, byMonth, income, expense, transfers, unknown, discardedLines },
  }
}
