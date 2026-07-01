'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { Upload, RefreshCw, TrendingDown, Info } from 'lucide-react'
import { formatCurrency, MONTH_NAMES, currentMonth, currentYear } from '@/lib/utils'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import Badge from '@/components/ui/Badge'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { useReviewContext } from '@/lib/useReviewContext'
import ReviewBanner from '@/components/ui/ReviewBanner'

const CAT_LABELS: Record<string, string> = { personnel: 'Personal', fixed: 'Fijos', variable: 'Variables', taxes: 'Impuestos' }
const CAT_COLORS: Record<string, string> = { personnel: '#3b82f6', fixed: '#8b5cf6', variable: '#f59e0b', taxes: '#ef4444' }

export default function GastosPage() {
  const [expenses, setExpenses] = useState<any[]>([])
  const [lastBatch, setLastBatch] = useState<any>(null)
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [filterCat, setFilterCat] = useState('')
  const [uploadMsg, setUploadMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const reviewCtx = useReviewContext()
  const ctxApplied = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/gastos?month=${month}&year=${year}`)
    const data = await res.json()
    setExpenses(data.expenses)
    setLastBatch(data.lastBatch)
    setLoading(false)
  }, [month, year])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!reviewCtx || ctxApplied.current) return
    if (reviewCtx.fromReview && reviewCtx.month && reviewCtx.year) {
      setMonth(reviewCtx.month)
      setYear(reviewCtx.year)
      ctxApplied.current = true
    }
  }, [reviewCtx])

  const filtered = filterCat ? expenses.filter(e => e.category === filterCat) : expenses
  const byCategory = ['personnel', 'fixed', 'variable', 'taxes'].map(cat => ({
    cat, label: CAT_LABELS[cat],
    total: expenses.filter(e => e.category === cat).reduce((s, e) => s + e.amount, 0),
    color: CAT_COLORS[cat],
  })).filter(c => c.total > 0)
  const grandTotal = expenses.reduce((s, e) => s + e.amount, 0)

  async function handleUpload(file: File) {
    setUploading(true)
    setUploadMsg(null)
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/gastos/import', { method: 'POST', body: fd })
    const result = await res.json()
    setUploading(false)
    if (result.error) {
      setUploadMsg({ type: 'err', text: result.error })
    } else {
      const parts = [`${result.expensesCount} gastos para ${result.year}`]
      if (result.hoursImported > 0) parts.push(`${result.hoursImported} horas de trabajadoras`)
      if (result.assignmentsImported > 0) parts.push(`${result.assignmentsImported} asignaciones`)
      if (result.vatApplied > 0) parts.push(`${result.vatApplied} IVA aplicados`)
      setUploadMsg({ type: 'ok', text: `Importados: ${parts.join(' · ')}` })
      load()
    }
  }

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Gastos</h1>
          <p className="text-sm text-slate-500 mt-0.5">Importados desde CONTABILIDAD.xlsx</p>
        </div>
        <div className="flex gap-2">
          <select value={month} onChange={e => setMonth(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none">
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select value={year} onChange={e => setYear(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <Button icon={RefreshCw} size="sm" onClick={load}>Actualizar</Button>
        </div>
      </div>

      {reviewCtx?.fromReview && <ReviewBanner issue={reviewCtx.issue} />}

      {/* Upload box */}
      <Card padding="md">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-slate-700 mb-1">Importar Excel de contabilidad</p>
            {lastBatch ? (
              <p className="text-xs text-slate-500">
                Último import: <strong>{lastBatch.file?.originalName ?? 'Desconocido'}</strong> · {new Date(lastBatch.importedAt).toLocaleDateString('es-ES')}
              </p>
            ) : <p className="text-xs text-slate-400">Aún no se ha importado ningún Excel.</p>}
            <p className="text-xs text-amber-600 mt-1.5 flex items-center gap-1">
              <Info size={12} /> Al importar un Excel se reemplazarán los gastos del año correspondiente.
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden"
              onChange={e => e.target.files?.[0] && handleUpload(e.target.files[0])} />
            <Button icon={Upload} variant="primary" loading={uploading} onClick={() => fileRef.current?.click()}>
              Subir Excel
            </Button>
          </div>
        </div>
        {uploadMsg && (
          <div className={`mt-3 px-3 py-2 rounded-lg text-sm ${uploadMsg.type === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
            {uploadMsg.text}
          </div>
        )}
      </Card>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {byCategory.map(c => (
          <button key={c.cat} onClick={() => setFilterCat(filterCat === c.cat ? '' : c.cat)}
            className={`bg-white rounded-xl border p-4 text-left transition-all ${filterCat === c.cat ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-100 hover:border-slate-200'}`}>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: c.color }} />
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{c.label}</span>
            </div>
            <p className="text-xl font-700 text-slate-900">{formatCurrency(c.total)}</p>
            <p className="text-xs text-slate-400 mt-0.5">{grandTotal > 0 ? ((c.total / grandTotal) * 100).toFixed(1) : 0}% del total</p>
          </button>
        ))}
      </div>

      {/* Charts */}
      {byCategory.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Card padding="md" className="lg:col-span-2">
            <CardHeader><CardTitle>Gastos por categoría</CardTitle></CardHeader>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={byCategory} margin={{ left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={36} />
                <Tooltip formatter={(v: any) => formatCurrency(v)} />
                <Bar dataKey="total" name="Total" radius={[6, 6, 0, 0]}>
                  {byCategory.map((c, i) => <Cell key={i} fill={c.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>
          <Card padding="md">
            <CardHeader><CardTitle>Desglose</CardTitle></CardHeader>
            <ResponsiveContainer width="100%" height={160}>
              <PieChart>
                <Pie data={byCategory} dataKey="total" cx="50%" cy="50%" innerRadius={40} outerRadius={68} paddingAngle={3}>
                  {byCategory.map((c, i) => <Cell key={i} fill={c.color} />)}
                </Pie>
                <Tooltip formatter={(v: any) => formatCurrency(v)} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-2 mt-3">
              {byCategory.map(c => (
                <div key={c.cat} className="flex justify-between items-center text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: c.color }} />
                    <span className="text-slate-600">{c.label}</span>
                  </div>
                  <span className="font-semibold text-slate-800">{formatCurrency(c.total)}</span>
                </div>
              ))}
              <div className="flex justify-between items-center text-xs pt-2 border-t border-slate-100">
                <span className="font-semibold text-slate-700">Total</span>
                <span className="font-700 text-slate-900">{formatCurrency(grandTotal)}</span>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Table */}
      <Card padding="none">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <CardTitle>Detalle de gastos {filterCat ? `— ${CAT_LABELS[filterCat]}` : ''}</CardTitle>
          {filterCat && (
            <button onClick={() => setFilterCat('')} className="text-xs text-blue-600 hover:underline">
              Quitar filtro
            </button>
          )}
        </div>
        {loading ? (
          <p className="text-sm text-slate-400 text-center py-10">Cargando...</p>
        ) : filtered.length === 0 ? (
          <EmptyState icon={TrendingDown} title="Sin gastos en este periodo"
            description="Importa el Excel de contabilidad para ver los gastos." />
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Concepto</th>
                <th>Categoría</th>
                <th>IVA</th>
                <th className="text-right">IVA deducible</th>
                <th className="text-right">Importe</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(e => (
                <tr key={e.id} className={reviewCtx?.expenseId === e.id ? 'ring-2 ring-blue-400 bg-blue-50' : ''}>
                  <td className="font-medium text-slate-800">{e.concept}</td>
                  <td>
                    <span className="inline-flex items-center gap-1.5 text-xs">
                      <span className="w-2 h-2 rounded-full" style={{ background: CAT_COLORS[e.category] ?? '#94a3b8' }} />
                      {CAT_LABELS[e.category] ?? e.category}
                    </span>
                  </td>
                  <td><VatBadge treatment={e.vatTreatment} /></td>
                  <td className="text-right text-xs">
                    {e.vatDeductible && e.vatAmount > 0
                      ? <span className="text-emerald-700 font-semibold">{formatCurrency(e.vatAmount)}</span>
                      : <span className="text-slate-300">—</span>}
                  </td>
                  <td className="text-right font-semibold text-slate-900">{formatCurrency(e.amount)}</td>
                </tr>
              ))}
              <tr className="bg-slate-50">
                <td colSpan={3} className="font-semibold text-slate-700">Total</td>
                <td className="text-right text-xs font-semibold text-emerald-700">
                  {formatCurrency(filtered.filter(e => e.vatDeductible).reduce((s: number, e: any) => s + (e.vatAmount ?? 0), 0))}
                </td>
                <td className="text-right font-700 text-slate-900">{formatCurrency(filtered.reduce((s, e) => s + e.amount, 0))}</td>
              </tr>
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}

const VAT_BADGE: Record<string, { label: string; cls: string }> = {
  includes_vat: { label: '21% IVA', cls: 'bg-blue-50 text-blue-700' },
  no_vat:       { label: 'Sin IVA', cls: 'bg-slate-100 text-slate-500' },
  tax_payment:  { label: 'Pago fiscal', cls: 'bg-red-50 text-red-600' },
  unknown:      { label: 'Sin clasificar', cls: 'bg-amber-50 text-amber-600' },
  manual:       { label: 'Manual', cls: 'bg-violet-50 text-violet-600' },
}

function VatBadge({ treatment }: { treatment: string | null }) {
  if (!treatment) return <span className="text-slate-300 text-xs">—</span>
  const b = VAT_BADGE[treatment] ?? { label: treatment, cls: 'bg-slate-100 text-slate-500' }
  return <span className={`inline-block text-xs font-medium rounded-full px-2 py-0.5 ${b.cls}`}>{b.label}</span>
}
