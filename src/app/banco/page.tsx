'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { Upload, RefreshCw, TrendingUp, TrendingDown, AlertCircle, Landmark } from 'lucide-react'
import { formatCurrency, MONTH_NAMES, currentYear } from '@/lib/utils'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import EmptyState from '@/components/ui/EmptyState'
import { useReviewContext } from '@/lib/useReviewContext'
import ReviewBanner from '@/components/ui/ReviewBanner'

const DIR_LABELS: Record<string, string> = { income: 'Ingreso', expense: 'Gasto', transfer: 'Traspaso', unknown: 'Pendiente' }
const DIR_STATUS: Record<string, 'validated' | 'error' | 'pending' | 'info'> = { income: 'validated', expense: 'error', transfer: 'info', unknown: 'pending' }

const CAT_LABELS: Record<string, string> = {
  income: 'Ingreso', expense: 'Gasto', transfer: 'Traspaso',
}

export default function BancoPage() {
  const [data, setData] = useState<{ transactions: any[]; summary: any[] } | null>(null)
  const [year, setYear] = useState(currentYear())
  const [filterMonth, setFilterMonth] = useState(0)
  const [filterDir, setFilterDir] = useState('')
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [uploadMsg, setUploadMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const reviewCtx = useReviewContext()
  const ctxApplied = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    const params = new URLSearchParams({ year: String(year) })
    if (filterMonth) params.set('month', String(filterMonth))
    if (filterDir) params.set('direction', filterDir)
    const res = await fetch(`/api/banco?${params}`)
    const json = await res.json()
    setData(json)
    setLoading(false)
  }, [year, filterMonth, filterDir])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!reviewCtx || ctxApplied.current) return
    if (reviewCtx.fromReview && reviewCtx.month && reviewCtx.year) {
      setYear(reviewCtx.year)
      setFilterMonth(reviewCtx.month)
      ctxApplied.current = true
    }
  }, [reviewCtx])

  async function handleUpload(file: File) {
    setUploading(true)
    setUploadMsg(null)
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/banco/import', { method: 'POST', body: fd })
    const result = await res.json()
    setUploading(false)
    if (result.error) {
      setUploadMsg({ type: 'err', text: result.error })
    } else {
      const months = (result.months as number[]).map(m => MONTH_NAMES[m - 1]).join(', ')
      setUploadMsg({ type: 'ok', text: `${result.imported} transacciones importadas (${months})` })
      load()
    }
  }

  const transactions = data?.transactions ?? []
  const summary = data?.summary ?? []

  const totalIncome = summary.reduce((s, m) => s + (m.totalIncome ?? 0), 0)
  const totalExpense = summary.reduce((s, m) => s + (m.totalExpense ?? 0), 0)
  const totalTransfers = summary.reduce((s, m) => s + (m.totalTransfers ?? 0), 0)
  const unknownCount = summary.reduce((s, m) => s + (m.unknownCount ?? 0), 0)

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Banco</h1>
          <p className="text-sm text-slate-500 mt-0.5">Movimientos bancarios importados del PDF de cuenta</p>
        </div>
        <div className="flex gap-2 items-center">
          <select
            value={filterMonth}
            onChange={e => setFilterMonth(+e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
          >
            <option value={0}>Todos los meses</option>
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select
            value={filterDir}
            onChange={e => setFilterDir(e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
          >
            <option value="">Todos</option>
            <option value="income">Ingresos</option>
            <option value="expense">Gastos</option>
            <option value="transfer">Traspasos</option>
            <option value="unknown">Pendientes</option>
          </select>
          <select
            value={year}
            onChange={e => setYear(+e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
          >
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <Button icon={RefreshCw} size="sm" onClick={load}>Actualizar</Button>
        </div>
      </div>

      {reviewCtx?.fromReview && <ReviewBanner issue={reviewCtx.issue} />}

      {/* Upload */}
      <Card padding="md">
        <div
          className="border-2 border-dashed border-slate-200 rounded-xl p-6 flex flex-col items-center gap-3 cursor-pointer hover:border-blue-300 hover:bg-blue-50/30 transition-colors"
          onClick={() => fileRef.current?.click()}
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault()
            const f = e.dataTransfer.files[0]
            if (f) handleUpload(f)
          }}
        >
          <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
            <Upload size={18} className="text-slate-500" />
          </div>
          <div className="text-center">
            <p className="text-sm font-medium text-slate-700">
              {uploading ? 'Importando...' : 'Importar extracto bancario PDF'}
            </p>
            <p className="text-xs text-slate-400 mt-0.5">PDF del extracto CaixaBank · arrastra o haz clic</p>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".pdf"
            className="hidden"
            onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f) }}
          />
        </div>
        {uploadMsg && (
          <p className={`mt-3 text-sm text-center font-medium ${uploadMsg.type === 'ok' ? 'text-emerald-600' : 'text-red-500'}`}>
            {uploadMsg.text}
          </p>
        )}
      </Card>

      {/* Summary cards */}
      {summary.length > 0 && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card padding="md">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 flex items-center justify-center shrink-0">
                  <TrendingUp size={18} className="text-emerald-600" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Total cobrado</p>
                  <p className="text-xl font-700 text-emerald-700">{formatCurrency(totalIncome)}</p>
                </div>
              </div>
            </Card>
            <Card padding="md">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-red-50 flex items-center justify-center shrink-0">
                  <TrendingDown size={18} className="text-red-500" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Total pagado</p>
                  <p className="text-xl font-700 text-red-600">{formatCurrency(totalExpense)}</p>
                </div>
              </div>
            </Card>
            <Card padding="md">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <RefreshCw size={18} className="text-slate-500" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Traspasos internos</p>
                  <p className="text-xl font-700 text-slate-600">{formatCurrency(totalTransfers)}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">No es cobro ni pago</p>
                </div>
              </div>
            </Card>
            <Card padding="md">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${unknownCount > 0 ? 'bg-amber-50' : 'bg-slate-50'}`}>
                  <AlertCircle size={18} className={unknownCount > 0 ? 'text-amber-500' : 'text-slate-400'} />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Sin clasificar</p>
                  <p className={`text-xl font-700 ${unknownCount > 0 ? 'text-amber-600' : 'text-slate-400'}`}>{unknownCount}</p>
                </div>
              </div>
            </Card>
          </div>

          {/* Per-month summary table */}
          <Card>
            <CardHeader>
              <CardTitle>Resumen mensual</CardTitle>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-100">
                    <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Mes</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Ingresos</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Gastos</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Neto</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Mov.</th>
                    <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Sin clasif.</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.map(m => (
                    <tr key={m.month} className="border-b border-slate-50 hover:bg-slate-50">
                      <td className="px-4 py-3 font-medium text-slate-800">{MONTH_NAMES[m.month - 1]}</td>
                      <td className="px-4 py-3 text-right text-emerald-700 font-medium">{formatCurrency(m.totalIncome)}</td>
                      <td className="px-4 py-3 text-right text-red-600 font-medium">{formatCurrency(m.totalExpense)}</td>
                      <td className={`px-4 py-3 text-right font-700 ${m.totalIncome - m.totalExpense >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {formatCurrency(m.totalIncome - m.totalExpense)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-500">{m.transactionCount}</td>
                      <td className="px-4 py-3 text-right">
                        {m.unknownCount > 0
                          ? <span className="text-amber-600 font-medium">{m.unknownCount}</span>
                          : <span className="text-slate-300">—</span>
                        }
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* Transaction list */}
      <Card>
        <CardHeader>
          <CardTitle>Movimientos ({transactions.length})</CardTitle>
        </CardHeader>
        {loading ? (
          <div className="p-8 text-center text-slate-400 text-sm">Cargando...</div>
        ) : transactions.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="Sin movimientos bancarios"
            description="Importa el extracto PDF del banco para ver los movimientos."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Mes</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Descripción</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Categoría</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Importe</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Saldo</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Tipo</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((t: any) => (
                  <tr key={t.id} className={`border-b border-slate-50 hover:bg-slate-50${reviewCtx?.transactionId === t.id ? ' ring-2 ring-blue-400 bg-blue-50' : ''}`}>
                    <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">{MONTH_NAMES[t.month - 1]}</td>
                    <td className="px-4 py-2.5 text-slate-800 max-w-xs">
                      <p className="truncate">{t.description}</p>
                      {t.counterparty && <p className="text-xs text-slate-400 truncate">{t.counterparty}</p>}
                    </td>
                    <td className="px-4 py-2.5 text-slate-500 text-xs">{t.subcategory ?? t.category ?? '—'}</td>
                    <td className={`px-4 py-2.5 text-right font-700 whitespace-nowrap ${
                      t.direction === 'income' ? 'text-emerald-700' : t.direction === 'expense' ? 'text-red-600' : 'text-slate-500'
                    }`}>
                      {t.direction === 'income' ? '+' : t.direction === 'expense' ? '-' : ''}
                      {formatCurrency(t.amount)}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-400 text-xs whitespace-nowrap">
                      {t.balanceAfter != null ? formatCurrency(t.balanceAfter) : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge status={DIR_STATUS[t.direction] ?? 'info'} label={DIR_LABELS[t.direction] ?? t.direction} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
