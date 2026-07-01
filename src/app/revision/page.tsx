'use client'

import { useState, useEffect, useCallback } from 'react'
import { AlertCircle, CheckCircle2, Clock, ExternalLink } from 'lucide-react'
import { MONTH_NAMES, currentMonth, currentYear } from '@/lib/utils'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Link from 'next/link'
import ResolverModal, { ResolverType, ResolverContext } from '@/components/ui/ResolverModal'

const TYPE_LABEL: Record<string, string> = {
  invoice_pending:     'Factura pendiente',
  invoice_error:       'Error en factura',
  invoice_duplicate:   'Posible duplicado',
  new_client:          'Cliente nuevo',
  similar_clients:     'Clientes parecidos',
  missing_hours:       'Faltan horas',
  missing_payroll:     'Falta nómina',
  payroll_pending:     'Nómina pendiente',
  new_worker:          'Trabajadora nueva',
  expense_category:    'Categoría de gasto',
  expense_vat_unknown: 'IVA sin clasificar',
  bank_unmatched:      'Banco sin conciliar',
}

const TYPE_COLOR: Record<string, string> = {
  invoice_pending:     'text-amber-600',
  invoice_error:       'text-red-600',
  invoice_duplicate:   'text-purple-600',
  new_client:          'text-blue-600',
  similar_clients:     'text-orange-600',
  missing_hours:       'text-red-500',
  missing_payroll:     'text-amber-600',
  payroll_pending:     'text-amber-600',
  new_worker:          'text-blue-600',
  expense_category:    'text-slate-600',
  expense_vat_unknown: 'text-violet-600',
  bank_unmatched:      'text-sky-600',
}

interface ReviewEntry {
  id: string
  type: string
  title: string
  description?: string
  createdAt?: string
  resolverType: ResolverType | null
  context: ResolverContext
  advancedHref?: string
  _month?: number
}

// Render a group of items of the same type
function TypeGroup({ type, entries, onResolve }: { type: string; entries: ReviewEntry[]; onResolve: (item: ReviewEntry) => void }) {
  return (
    <Card padding="none">
      <div className="flex items-center gap-3 px-5 py-3 border-b border-slate-100 bg-slate-50/50 rounded-t-xl">
        <AlertCircle size={15} className={TYPE_COLOR[type] ?? 'text-slate-500'} />
        <p className="text-sm font-semibold text-slate-700">{TYPE_LABEL[type] ?? type}</p>
        <span className="ml-auto text-xs font-medium text-slate-500 bg-slate-100 rounded-full px-2 py-0.5">
          {entries.length}
        </span>
      </div>
      <div className="divide-y divide-slate-50">
        {entries.map(item => (
          <div key={item.id} className="flex items-start gap-4 px-5 py-4">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-800">{item.title}</p>
              {item.description && (
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{item.description}</p>
              )}
              {item.createdAt && (
                <div className="flex items-center gap-1 mt-1.5 text-xs text-slate-400">
                  <Clock size={11} />
                  {new Date(item.createdAt).toLocaleDateString('es-ES')}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {item.resolverType ? (
                <Button icon={CheckCircle2} size="sm" variant="primary" onClick={() => onResolve(item)}>
                  Resolver
                </Button>
              ) : item.advancedHref ? (
                <Link href={item.advancedHref}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap">
                  Abrir y corregir <ExternalLink size={11} />
                </Link>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}

export default function RevisionPage() {
  const [data, setData] = useState<{ items: ReviewEntry[]; dynamic: ReviewEntry[]; total: number } | null>(null)
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const [loading, setLoading] = useState(true)
  const [modalItem, setModalItem] = useState<ReviewEntry | null>(null)

  const isAnnual = month === 0

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/revision?month=${month}&year=${year}`)
    setData(await res.json())
    setLoading(false)
  }, [month, year])

  useEffect(() => { load() }, [load])

  const allItems: ReviewEntry[] = [...(data?.items ?? []), ...(data?.dynamic ?? [])]

  // Monthly mode: group by type
  const groupedByType = allItems.reduce<Record<string, ReviewEntry[]>>((acc, item) => {
    const g = item.type ?? 'other'
    if (!acc[g]) acc[g] = []
    acc[g].push(item)
    return acc
  }, {})

  // Annual mode: group dynamic by month (DB items shown separately at top)
  const annualByMonth: Record<number, Record<string, ReviewEntry[]>> = {}
  if (isAnnual) {
    const dynamicItems = data?.dynamic ?? []
    dynamicItems.forEach(item => {
      const m = item._month ?? 0
      if (!annualByMonth[m]) annualByMonth[m] = {}
      const g = item.type ?? 'other'
      if (!annualByMonth[m][g]) annualByMonth[m][g] = []
      annualByMonth[m][g].push(item)
    })
  }

  const dbCount = data?.items?.length ?? 0
  const dynamicCount = data?.dynamic?.length ?? 0

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Revisión</h1>
          <p className="text-sm text-slate-500 mt-0.5">Elementos pendientes — se resuelven corrigiendo el dato real</p>
        </div>
        <div className="flex gap-2">
          <select
            value={month}
            onChange={e => setMonth(+e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none"
          >
            <option value={0}>Todo el año</option>
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select value={year} onChange={e => setYear(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Total pendientes</p>
          <p className="text-3xl font-700 text-slate-900 mt-1">{loading ? '…' : data?.total ?? 0}</p>
          <p className="text-xs text-slate-400 mt-0.5">{isAnnual ? `Todo ${year}` : MONTH_NAMES[month - 1]}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Registrados</p>
          <p className="text-3xl font-700 text-slate-900 mt-1">{loading ? '…' : dbCount}</p>
          <p className="text-xs text-slate-400 mt-0.5">En base de datos</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{isAnnual ? 'Detectados (año)' : 'Este mes'}</p>
          <p className="text-3xl font-700 text-slate-900 mt-1">{loading ? '…' : dynamicCount}</p>
          <p className="text-xs text-slate-400 mt-0.5">{isAnnual ? `Pendientes en ${year}` : `Detectados para ${MONTH_NAMES[month - 1]}`}</p>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-400 text-center py-10">Cargando...</p>
      ) : allItems.length === 0 ? (
        <Card padding="lg">
          <div className="flex flex-col items-center py-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 flex items-center justify-center mb-4">
              <CheckCircle2 size={24} className="text-emerald-500" />
            </div>
            <h3 className="text-base font-semibold text-slate-700 mb-1">Todo al día</h3>
            <p className="text-sm text-slate-400 max-w-xs">
              {isAnnual
                ? `No hay elementos pendientes en ${year}.`
                : `No hay elementos pendientes para ${MONTH_NAMES[month - 1]} ${year}.`}
            </p>
          </div>
        </Card>
      ) : isAnnual ? (
        /* ── Vista anual: DB items globales + dinámicos agrupados por mes ── */
        <div className="space-y-6">
          {/* Global DB items (ReviewItems sin mes específico) */}
          {dbCount > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide px-1">
                Pendientes generales
              </h2>
              <div className="space-y-3">
                {Object.entries(
                  (data?.items ?? []).reduce<Record<string, ReviewEntry[]>>((acc, item) => {
                    const g = item.type ?? 'other'
                    if (!acc[g]) acc[g] = []
                    acc[g].push(item)
                    return acc
                  }, {})
                ).map(([type, entries]) => (
                  <TypeGroup key={type} type={type} entries={entries} onResolve={setModalItem} />
                ))}
              </div>
            </div>
          )}

          {/* Dynamic items grouped by month */}
          {Array.from({ length: 12 }, (_, i) => i + 1).map(m => {
            const byType = annualByMonth[m]
            if (!byType || Object.keys(byType).length === 0) return null
            const monthCount = Object.values(byType).reduce((s, arr) => s + arr.length, 0)
            return (
              <div key={m} className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wide px-1 flex items-center gap-2">
                  {MONTH_NAMES[m - 1].toUpperCase()} {year}
                  <span className="bg-slate-100 text-slate-500 rounded-full px-2 py-0.5 font-medium normal-case">
                    {monthCount} pendiente{monthCount !== 1 ? 's' : ''}
                  </span>
                </h2>
                <div className="space-y-3">
                  {Object.entries(byType).map(([type, entries]) => (
                    <TypeGroup key={`${m}-${type}`} type={type} entries={entries} onResolve={setModalItem} />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        /* ── Vista mensual: agrupado por tipo ── */
        <div className="space-y-4">
          {Object.entries(groupedByType).map(([type, entries]) => (
            <TypeGroup key={type} type={type} entries={entries} onResolve={setModalItem} />
          ))}
        </div>
      )}

      {/* Resolver Modal */}
      {modalItem && modalItem.resolverType && (
        <ResolverModal
          open={!!modalItem}
          onClose={() => setModalItem(null)}
          onResolved={load}
          type={modalItem.resolverType}
          title={modalItem.title}
          description={modalItem.description}
          context={modalItem.context}
          advancedHref={modalItem.advancedHref}
        />
      )}
    </div>
  )
}
