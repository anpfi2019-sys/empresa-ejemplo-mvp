import type { BankTransaction, PrismaClient } from '@prisma/client'

type MatchType = 'invoice' | 'expense' | 'payroll'

export type BankMatch = {
  matchedEntityType: MatchType
  matchedEntityId: string
  direction: 'income' | 'expense'
  category: string
  subcategory?: string | null
  confidence: number
  notes: string
}

const MONEY_TOLERANCE = 0.02
const MATCHED_TYPES = new Set(['invoice', 'expense', 'payroll'])
const STOP_WORDS = new Set([
  'SLU', 'SLL', 'SLA', 'SLS', 'SA', 'SAD', 'SLC', 'THE', 'DEL', 'LAS', 'LOS',
  'COMUNIDAD', 'COMUNIDADES', 'COMUNITAT', 'PROPIETARIOS', 'PROPIETARIS',
])

function cents(n: number | null | undefined): number {
  return Math.round((n ?? 0) * 100)
}

function sameMoney(a: number | null | undefined, b: number | null | undefined): boolean {
  return Math.abs(cents(a) - cents(b)) <= cents(MONEY_TOLERANCE)
}

function normalize(text: string | null | undefined): string {
  return (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}

function tokens(text: string | null | undefined): string[] {
  return normalize(text)
    .split(' ')
    .filter(t => t.length >= 3 && !STOP_WORDS.has(t))
}

function tokenMatches(a: string, b: string): boolean {
  if (a === b || a.includes(b) || b.includes(a)) return true
  return a.length >= 6 && b.length >= 6 && a.slice(0, 6) === b.slice(0, 6)
}

function hasTokenOverlap(haystack: string, names: Array<string | null | undefined>): boolean {
  const hayTokens = tokens(haystack)
  if (hayTokens.length === 0) return false
  return names.some(name => {
    const nameTokens = tokens(name)
    if (nameTokens.length === 0) return false
    return nameTokens.some(token => hayTokens.some(hayToken => tokenMatches(hayToken, token)))
  })
}

function txText(tx: Pick<BankTransaction, 'description' | 'counterparty'>): string {
  return `${tx.description ?? ''} ${tx.counterparty ?? ''}`
}

function appendNote(existing: string | null, addition: string): string {
  return existing ? `${existing} | ${addition}` : addition
}

async function alreadyMatched(prisma: PrismaClient, type: MatchType, id: string, txId?: string): Promise<boolean> {
  const existing = await prisma.bankTransaction.findFirst({
    where: {
      matchedEntityType: type,
      matchedEntityId: id,
      status: 'matched',
      ...(txId ? { NOT: { id: txId } } : {}),
    },
    select: { id: true },
  })
  return !!existing
}

async function matchInvoice(prisma: PrismaClient, tx: BankTransaction): Promise<BankMatch | null> {
  const candidates = await prisma.invoice.findMany({
    where: {
      status: 'validated',
      totalAmount: { gte: tx.amount - MONEY_TOLERANCE, lte: tx.amount + MONEY_TOLERANCE },
      date: { lte: tx.date },
    },
    include: { client: { include: { aliases: true } } },
  })

  const hinted = candidates
    .filter(inv => hasTokenOverlap(txText(tx), [
      inv.detectedClientName,
      inv.client?.displayName,
      inv.client?.legalName,
      ...(inv.client?.aliases.map(a => a.alias) ?? []),
    ]))
    .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0))

  for (const inv of hinted) {
    if (!inv.totalAmount || !sameMoney(inv.totalAmount, tx.amount)) continue
    if (await alreadyMatched(prisma, 'invoice', inv.id, tx.id)) continue
    return {
      matchedEntityType: 'invoice',
      matchedEntityId: inv.id,
      direction: 'income',
      category: 'income',
      subcategory: 'cobro_cliente',
      confidence: 0.96,
      notes: `Conciliado automaticamente con factura ${inv.invoiceNumber ?? inv.id} por importe total con IVA.`,
    }
  }

  return null
}

async function matchExpense(prisma: PrismaClient, tx: BankTransaction): Promise<BankMatch | null> {
  const candidates = await prisma.expense.findMany({
    where: {
      year: tx.year,
      month: tx.month,
      amount: { gte: tx.amount - MONEY_TOLERANCE, lte: tx.amount + MONEY_TOLERANCE },
    },
  })

  const hinted = candidates
    .filter(exp => hasTokenOverlap(txText(tx), [exp.bankName, exp.concept, exp.subcategory]))
    .sort((a, b) => {
      const aBank = hasTokenOverlap(txText(tx), [a.bankName]) ? 1 : 0
      const bBank = hasTokenOverlap(txText(tx), [b.bankName]) ? 1 : 0
      return bBank - aBank
    })

  for (const exp of hinted) {
    if (!sameMoney(exp.amount, tx.amount)) continue
    if (await alreadyMatched(prisma, 'expense', exp.id, tx.id)) continue
    return {
      matchedEntityType: 'expense',
      matchedEntityId: exp.id,
      direction: 'expense',
      category: exp.category === 'taxes' ? 'tax' : 'expense',
      subcategory: exp.subcategory,
      confidence: 0.95,
      notes: `Conciliado automaticamente con gasto "${exp.concept}".`,
    }
  }

  return null
}

async function matchPayroll(prisma: PrismaClient, tx: BankTransaction): Promise<BankMatch | null> {
  const payrolls = await prisma.payroll.findMany({
    where: { year: tx.year, month: tx.month, status: { notIn: ['ignored', 'error', 'duplicate'] } },
    include: { worker: { include: { aliases: true } } },
  })

  const hinted = payrolls.filter(payroll => hasTokenOverlap(txText(tx), [
    payroll.detectedWorkerName,
    payroll.worker?.name,
    ...(payroll.worker?.aliases.map(a => a.alias) ?? []),
  ]))

  for (const payroll of hinted) {
    const possibleAmounts = [payroll.netSalary, payroll.salaryAmount, payroll.totalDevengado]
    if (!possibleAmounts.some(amount => sameMoney(amount, tx.amount))) continue
    if (await alreadyMatched(prisma, 'payroll', payroll.id, tx.id)) continue
    return {
      matchedEntityType: 'payroll',
      matchedEntityId: payroll.id,
      direction: 'expense',
      category: 'expense',
      subcategory: 'payroll',
      confidence: 0.9,
      notes: `Conciliado automaticamente con nomina de ${payroll.worker?.name ?? payroll.detectedWorkerName ?? payroll.id}.`,
    }
  }

  return null
}

export async function findBankMatch(
  prisma: PrismaClient,
  tx: BankTransaction,
  preferredType?: MatchType,
): Promise<BankMatch | null> {
  if (tx.direction === 'transfer' || tx.category === 'transfer') return null

  const matchers: Record<MatchType, () => Promise<BankMatch | null>> = {
    invoice: () => matchInvoice(prisma, tx),
    expense: () => matchExpense(prisma, tx),
    payroll: () => matchPayroll(prisma, tx),
  }
  const firstMatch = async (ordered: MatchType[]) => {
    for (const type of ordered) {
      const match = await matchers[type]()
      if (match) return match
    }
    return null
  }

  if (preferredType) return matchers[preferredType]()

  if (tx.direction === 'income' || tx.matchedEntityType === 'invoice') {
    return matchInvoice(prisma, tx)
  }

  if (tx.subcategory === 'payroll' || tx.matchedEntityType === 'payroll') {
    return matchPayroll(prisma, tx)
  }

  if (tx.direction === 'expense' || tx.matchedEntityType === 'expense' || tx.matchedEntityType === 'tax_payment') {
    return firstMatch(['expense', 'payroll'])
  }

  return firstMatch(['invoice', 'expense', 'payroll'])
}

export async function applyBankMatch(
  prisma: PrismaClient,
  tx: BankTransaction,
  preferredType?: MatchType,
): Promise<BankMatch | null> {
  const match = await findBankMatch(prisma, tx, preferredType)
  if (!match) return null

  await prisma.bankTransaction.update({
    where: { id: tx.id },
    data: {
      direction: match.direction,
      category: match.category,
      subcategory: match.subcategory,
      matchedEntityType: match.matchedEntityType,
      matchedEntityId: match.matchedEntityId,
      status: 'matched',
      confidence: match.confidence,
      notes: appendNote(tx.notes, match.notes),
    },
  })

  return match
}

export async function validateConcreteBankMatch(
  prisma: PrismaClient,
  matchedEntityType: string | null | undefined,
  matchedEntityId: string | null | undefined,
): Promise<string | null> {
  if (!MATCHED_TYPES.has(matchedEntityType ?? '')) return null
  if (!matchedEntityId) return `Falta matchedEntityId para ${matchedEntityType}.`

  if (matchedEntityType === 'invoice') {
    const found = await prisma.invoice.findUnique({ where: { id: matchedEntityId }, select: { id: true } })
    return found ? null : 'La factura conciliada no existe.'
  }
  if (matchedEntityType === 'expense') {
    const found = await prisma.expense.findUnique({ where: { id: matchedEntityId }, select: { id: true } })
    return found ? null : 'El gasto conciliado no existe.'
  }
  if (matchedEntityType === 'payroll') {
    const found = await prisma.payroll.findUnique({ where: { id: matchedEntityId }, select: { id: true } })
    return found ? null : 'La nomina conciliada no existe.'
  }

  return null
}
