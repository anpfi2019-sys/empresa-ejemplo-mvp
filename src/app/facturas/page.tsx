'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import {
  FileText, Upload, CheckCircle, XCircle, Edit2, Trash2,
  RefreshCw, AlertCircle, Search, Filter, ChevronDown,
  CheckSquare, Square, RotateCcw, Calendar,
} from 'lucide-react'
import { formatCurrency, MONTH_NAMES, currentYear } from '@/lib/utils'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import EmptyState from '@/components/ui/EmptyState'
import { useReviewContext } from '@/lib/useReviewContext'
import ReviewBanner from '@/components/ui/ReviewBanner'

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente', validated: 'Validada', error: 'Sin fecha/error',
  duplicate: 'Posible duplicada', ignored: 'Ignorada',
}
const STATUS_BADGE: Record<string, any> = {
  pending: 'pending', validated: 'validated', error: 'error',
  duplicate: 'warning', ignored: 'ignored',
}

type FilterMode = '' | 'pending' | 'validated' | 'error' | 'duplicate' | 'ignored' | 'no_date' | 'no_client' | 'no_amount' | 'needs_review'

export default function FacturasPage() {
  const [invoices, setInvoices] = useState<any[]>([])
  const [clients, setClients] = useState<any[]>([])
  const [filterYear, setFilterYear] = useState(currentYear())
  const [filterMonth, setFilterMonth] = useState(0)   // 0 = all
  const [filterMode, setFilterMode] = useState<FilterMode>('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [reprocessing, setReprocessing] = useState(false)
  const [reconciling, setReconciling] = useState(false)
  const [reconcileResult, setReconcileResult] = useState<any>(null)
  const [uploadResults, setUploadResults] = useState<any[]>([])
  const [reprocessResult, setReprocessResult] = useState<any>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [editId, setEditId] = useState<string | null>(null)
  const [editData, setEditData] = useState<any>({})
  const [dragging, setDragging] = useState(false)
  const [bulkConfirm, setBulkConfirm] = useState<{ action: string; label: string; filter?: string } | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const reviewCtx = useReviewContext()
  const ctxApplied = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    const params = new URLSearchParams()
    if (filterMonth > 0) params.set('month', String(filterMonth))
    if (filterYear) params.set('year', String(filterYear))
    if (filterMode === 'no_date') params.set('noDate', '1')
    else if (filterMode === 'no_client') params.set('noClient', '1')
    else if (filterMode === 'no_amount') params.set('noAmount', '1')
    else if (filterMode === 'needs_review') params.set('needsReview', '1')
    else if (filterMode) params.set('status', filterMode)
    if (search) params.set('search', search)

    const [invRes, cliRes] = await Promise.all([
      fetch(`/api/facturas?${params}`),
      fetch('/api/clientes'),
    ])
    setInvoices(await invRes.json())
    setClients(await cliRes.json())
    setSelectedIds(new Set())
    setLoading(false)
  }, [filterMonth, filterYear, filterMode, search])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!reviewCtx || ctxApplied.current) return
    if (reviewCtx.fromReview && reviewCtx.month && reviewCtx.year) {
      setFilterMonth(reviewCtx.month)
      setFilterYear(reviewCtx.year)
      ctxApplied.current = true
    }
  }, [reviewCtx])

  // ── Summary counts ───────────────────────────────────────────────────────
  const counts = {
    validated: invoices.filter(i => i.status === 'validated').length,
    pending: invoices.filter(i => i.status === 'pending').length,
    error: invoices.filter(i => i.status === 'error').length,
    duplicate: invoices.filter(i => i.status === 'duplicate').length,
    total: invoices.length,
  }
  const totals = {
    base: invoices.filter(i => i.status === 'validated').reduce((s, i) => s + (i.baseAmount ?? 0), 0),
    vat: invoices.filter(i => i.status === 'validated').reduce((s, i) => s + (i.vatAmount ?? 0), 0),
    total: invoices.filter(i => i.status === 'validated').reduce((s, i) => s + (i.totalAmount ?? 0), 0),
  }

  // ── Selection helpers ────────────────────────────────────────────────────
  const allSelected = invoices.length > 0 && selectedIds.size === invoices.length
  const toggleAll = () => setSelectedIds(allSelected ? new Set() : new Set(invoices.map(i => i.id)))
  const toggleOne = (id: string) => {
    const next = new Set(selectedIds)
    next.has(id) ? next.delete(id) : next.add(id)
    setSelectedIds(next)
  }

  // ── Upload ───────────────────────────────────────────────────────────────
  async function uploadFiles(files: FileList) {
    setUploading(true)
    setUploadResults([])
    const fd = new FormData()
    Array.from(files).forEach(f => fd.append('files', f))
    fd.append('source', 'manual_upload')
    const res = await fetch('/api/facturas', { method: 'POST', body: fd })
    const data = await res.json()
    setUploadResults(data.results ?? [])
    setUploading(false)
    load()
  }

  // ── Reprocess ────────────────────────────────────────────────────────────
  async function reprocess(filter: string) {
    setReprocessing(true)
    setReprocessResult(null)
    const body: any = { filter }
    if (filter === 'ids') body.ids = Array.from(selectedIds)
    const res = await fetch('/api/facturas/reprocess', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    setReprocessResult(await res.json())
    setReprocessing(false)
    load()
  }

  // ── Reconcile missing files ──────────────────────────────────────────────
  async function reconcile() {
    setReconciling(true)
    setReconcileResult(null)
    const res = await fetch('/api/facturas/reconcile', { method: 'POST' })
    setReconcileResult(await res.json())
    setReconciling(false)
    load()
  }

  // ── Patch / delete ───────────────────────────────────────────────────────
  async function patchInvoice(id: string, updates: any) {
    await fetch(`/api/facturas/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(updates) })
    load()
  }

  async function deleteInvoice(id: string) {
    if (!confirm('¿Eliminar esta factura?')) return
    await fetch(`/api/facturas/${id}`, { method: 'DELETE' })
    load()
  }

  // ── Bulk actions ─────────────────────────────────────────────────────────
  async function executeBulk() {
    if (!bulkConfirm || confirmText !== 'BORRAR') return
    const { action, filter } = bulkConfirm

    if (action === 'delete') {
      await fetch('/api/facturas/bulk', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filter: filter ?? 'ids', ids: Array.from(selectedIds), deleteFiles: false }),
      })
    } else if (action === 'delete_error') {
      await fetch('/api/facturas/bulk', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filter: 'status', status: 'error' }),
      })
    } else if (action === 'delete_excel') {
      await fetch('/api/facturas/bulk', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filter: 'excel' }),
      })
    } else if (action === 'delete_month' && filterMonth > 0) {
      await fetch('/api/facturas/bulk', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filter: 'month', month: filterMonth, year: filterYear }),
      })
    }

    setBulkConfirm(null)
    setConfirmText('')
    load()
  }

  async function bulkPatch(action: string, extra?: any) {
    if (!selectedIds.size) return
    await fetch('/api/facturas/bulk', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: Array.from(selectedIds), action, ...extra }),
    })
    load()
  }

  // ── Edit ─────────────────────────────────────────────────────────────────
  function startEdit(inv: any) {
    setEditId(inv.id)
    setEditData({
      invoiceNumber: inv.invoiceNumber ?? '',
      clientId: inv.clientId ?? '',
      month: inv.month ?? '',
      year: inv.year ?? filterYear,
      baseAmount: inv.baseAmount ?? '',
      vatAmount: inv.vatAmount ?? '',
      totalAmount: inv.totalAmount ?? '',
      notes: inv.notes ?? '',
      status: inv.status,
    })
  }

  function editField(k: string, v: any) {
    const next = { ...editData, [k]: v }
    if (k === 'baseAmount' && v) {
      const base = parseFloat(v)
      if (!isNaN(base)) {
        next.vatAmount = (base * 0.21).toFixed(2)
        next.totalAmount = (base * 1.21).toFixed(2)
      }
    }
    setEditData(next)
  }

  async function saveEdit() {
    if (!editId) return
    await patchInvoice(editId, {
      ...editData,
      month: editData.month ? parseInt(editData.month) : undefined,
      year: editData.year ? parseInt(editData.year) : undefined,
      baseAmount: parseFloat(editData.baseAmount) || undefined,
      vatAmount: parseFloat(editData.vatAmount) || undefined,
      totalAmount: parseFloat(editData.totalAmount) || undefined,
    })
    setEditId(null)
  }

  const filterTabs: { key: FilterMode; label: string }[] = [
    { key: '', label: 'Todas' },
    { key: 'validated', label: 'Validadas' },
    { key: 'pending', label: 'Pendientes' },
    { key: 'error', label: 'Con error' },
    { key: 'duplicate', label: 'Duplicadas' },
    { key: 'ignored', label: 'Ignoradas' },
    { key: 'no_date', label: 'Sin fecha' },
    { key: 'no_client', label: 'Sin cliente' },
    { key: 'no_amount', label: 'Sin importe' },
    { key: 'needs_review', label: 'Revisar periodo' },
  ]

  const years = [filterYear - 1, filterYear, filterYear + 1]

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Facturas</h1>
          <p className="text-sm text-slate-500 mt-0.5">Emitidas por Ejemplo MVP Servicios S.L.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select value={filterMonth} onChange={e => setFilterMonth(+e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none">
            <option value={0}>Todos los meses</option>
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select value={filterYear} onChange={e => setFilterYear(+e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none">
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <Button icon={RefreshCw} size="sm" onClick={load} loading={loading}>Actualizar</Button>
        </div>
      </div>

      {reviewCtx?.fromReview && <ReviewBanner issue={reviewCtx.issue} />}

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Base validada</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(totals.base)}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">IVA repercutido</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(totals.vat)}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Total con IVA</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(totals.total)}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Estado</p>
          <p className="text-sm font-600 text-slate-700 mt-1">
            {counts.validated} validadas · {counts.pending} pendientes · {counts.error} errores
          </p>
        </div>
      </div>

      {/* Upload + tools row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Upload */}
        <Card padding="md">
          <p className="text-sm font-semibold text-slate-700 mb-3">Subir facturas en PDF</p>
          <div
            className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer ${dragging ? 'border-blue-400 bg-blue-50' : 'border-slate-200 hover:border-slate-300'}`}
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); e.dataTransfer.files.length && uploadFiles(e.dataTransfer.files) }}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={20} className="text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-600 font-medium">Arrastra PDFs o haz clic</p>
            <p className="text-xs text-slate-400 mt-1">Múltiples archivos permitidos</p>
          </div>
          <input ref={fileRef} type="file" accept=".pdf" multiple className="hidden"
            onChange={e => e.target.files?.length && uploadFiles(e.target.files)} />
          {uploading && <p className="text-sm text-blue-600 mt-3 text-center">Procesando archivos...</p>}
          {uploadResults.length > 0 && (
            <div className="mt-3 space-y-1.5 max-h-40 overflow-y-auto">
              {uploadResults.map((r, i) => (
                <div key={i} className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg ${r.status === 'ok' ? 'bg-emerald-50 text-emerald-700' : r.status === 'duplicate' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-600'}`}>
                  {r.status === 'ok' ? <CheckCircle size={12} /> : <XCircle size={12} />}
                  <span className="font-medium truncate flex-1">{r.name}</span>
                  <span className="shrink-0">{r.status === 'ok' ? `${Math.round((r.confidence ?? 0) * 100)}%` : r.message ?? r.status}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Tools */}
        <Card padding="md">
          <p className="text-sm font-semibold text-slate-700 mb-3">Herramientas</p>
          <div className="space-y-3">
            {/* Reprocess */}
            <div>
              <p className="text-xs text-slate-500 mb-2">Reprocesar PDFs con el parser corregido:</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" icon={RotateCcw} loading={reprocessing} onClick={() => reprocess('all')}>
                  Reprocesar todas
                </Button>
                <Button size="sm" icon={RotateCcw} loading={reprocessing} onClick={() => reprocess('error')}>
                  Solo errores
                </Button>
                {selectedIds.size > 0 && (
                  <Button size="sm" icon={RotateCcw} loading={reprocessing} onClick={() => reprocess('ids')}>
                    Selec. ({selectedIds.size})
                  </Button>
                )}
              </div>
            </div>
            {/* Reconcile */}
            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs text-slate-500 mb-2">Registrar PDFs en disco sin entrada en BD:</p>
              <Button size="sm" icon={RefreshCw} loading={reconciling} onClick={reconcile}>
                Reconciliar archivos
              </Button>
              {reconcileResult && (
                <p className="mt-2 text-xs text-slate-600">
                  {reconcileResult.total} archivos · {reconcileResult.created} nuevas · {reconcileResult.alreadyInDb} ya en BD · {reconcileResult.errors} errores
                </p>
              )}
            </div>
            {/* Bulk delete */}
            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs text-slate-500 mb-2">Borrado masivo (requiere confirmación):</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setBulkConfirm({ action: 'delete_error', label: 'todas las facturas con error' })}
                  className="px-3 py-1.5 text-xs rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors">
                  Borrar errores ({invoices.filter(i => i.status === 'error').length})
                </button>
                {filterMonth > 0 && (
                  <button onClick={() => setBulkConfirm({ action: 'delete_month', label: `todas las facturas de ${MONTH_NAMES[filterMonth - 1]} ${filterYear}` })}
                    className="px-3 py-1.5 text-xs rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors">
                    Borrar mes actual
                  </button>
                )}
                <button onClick={() => setBulkConfirm({ action: 'delete_excel', label: 'facturas importadas desde Excel' })}
                  className="px-3 py-1.5 text-xs rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 transition-colors">
                  Borrar importadas Excel
                </button>
              </div>
            </div>
          </div>

          {reprocessResult && (
            <div className="mt-3 px-3 py-2 rounded-lg bg-blue-50 text-blue-700 text-xs">
              Reprocesadas: {reprocessResult.total} · Actualizadas: {reprocessResult.updated} · Sin archivo: {reprocessResult.noFile} · Error parse: {reprocessResult.parseError}
            </div>
          )}
        </Card>
      </div>

      {/* Bulk confirm modal */}
      {bulkConfirm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-sm w-full mx-4">
            <h3 className="text-base font-700 text-slate-900 mb-2">Confirmar borrado</h3>
            <p className="text-sm text-slate-600 mb-4">
              Esto eliminará {bulkConfirm.label}. Esta acción no se puede deshacer.
            </p>
            <p className="text-xs text-slate-500 mb-2">Escribe <strong>BORRAR</strong> para confirmar:</p>
            <input value={confirmText} onChange={e => setConfirmText(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg mb-3 focus:outline-none focus:ring-2 focus:ring-red-400"
              placeholder="BORRAR" autoFocus />
            <div className="flex gap-2">
              <button onClick={executeBulk} disabled={confirmText !== 'BORRAR'}
                className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm font-semibold disabled:opacity-40 hover:bg-red-700 transition-colors">
                Eliminar
              </button>
              <button onClick={() => { setBulkConfirm(null); setConfirmText('') }}
                className="flex-1 py-2 border border-slate-200 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-50 transition-colors">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search + filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Nº factura, cliente, archivo…"
            className="pl-9 pr-4 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 w-60" />
        </div>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1.5 flex-wrap">
        {filterTabs.map(tab => {
          const count = tab.key === '' ? invoices.length
            : tab.key === 'no_date' ? invoices.filter(i => !i.month).length
            : tab.key === 'no_client' ? invoices.filter(i => !i.clientId && !i.detectedClientName).length
            : tab.key === 'no_amount' ? invoices.filter(i => !i.baseAmount).length
            : tab.key === 'needs_review' ? invoices.filter(i => i.needsPeriodReview).length
            : invoices.filter(i => i.status === tab.key).length
          return (
            <button key={tab.key} onClick={() => setFilterMode(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${filterMode === tab.key ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
              {tab.label}
              {count > 0 && (
                <span className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${filterMode === tab.key ? 'bg-white/20' : 'bg-slate-100'}`}>
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Bulk actions bar (shown when items selected) */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex-wrap">
          <span className="text-sm font-semibold text-blue-800">{selectedIds.size} seleccionadas</span>
          <div className="flex gap-2 flex-wrap ml-auto">
            <button onClick={() => bulkPatch('validate')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors">
              Validar todas
            </button>
            <button onClick={() => bulkPatch('ignore')}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-500 text-white hover:bg-slate-600 transition-colors">
              Ignorar todas
            </button>
            <button onClick={() => setBulkConfirm({ action: 'delete', label: `${selectedIds.size} facturas seleccionadas`, filter: 'ids' })}
              className="px-3 py-1.5 text-xs font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 transition-colors">
              Eliminar selec.
            </button>
            <button onClick={() => setSelectedIds(new Set())}
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-300 text-blue-700 hover:bg-blue-100 transition-colors">
              Deseleccionar
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <Card padding="none">
        {loading ? (
          <p className="text-sm text-slate-400 text-center py-10">Cargando…</p>
        ) : invoices.length === 0 ? (
          <EmptyState icon={FileText} title="Sin facturas en este filtro"
            description="Cambia los filtros o sube PDFs con el área de arriba." />
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="w-8">
                    <button onClick={toggleAll} className="text-slate-400 hover:text-slate-700">
                      {allSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                    </button>
                  </th>
                  <th>Estado</th>
                  <th>Nº Factura</th>
                  <th>Emisión</th>
                  <th>Mes servicio</th>
                  <th>Cliente detectado</th>
                  <th>Cliente asociado</th>
                  <th className="text-right">Base</th>
                  <th className="text-right">IVA</th>
                  <th className="text-right">Total</th>
                  <th>Conf.</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map(inv => (
                  editId === inv.id ? (
                    <tr key={inv.id} className="bg-blue-50">
                      <td></td>
                      <td>
                        <select className="px-2 py-1 text-xs border rounded bg-white" value={editData.status} onChange={e => editField('status', e.target.value)}>
                          {Object.keys(STATUS_LABEL).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                        </select>
                      </td>
                      <td>
                        <input className="w-24 px-2 py-1 text-xs border rounded" value={editData.invoiceNumber} onChange={e => editField('invoiceNumber', e.target.value)} placeholder="Nº" />
                      </td>
                      <td>
                        <div className="flex gap-1">
                          <select className="px-1 py-1 text-xs border rounded w-20" value={editData.month} onChange={e => editField('month', e.target.value)}>
                            <option value="">—</option>
                            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
                          </select>
                          <input type="number" className="w-16 px-1 py-1 text-xs border rounded" value={editData.year} onChange={e => editField('year', e.target.value)} placeholder="año" />
                        </div>
                      </td>
                      <td colSpan={2}>
                        <select className="w-44 px-2 py-1 text-xs border rounded bg-white" value={editData.clientId} onChange={e => editField('clientId', e.target.value)}>
                          <option value="">Sin asignar</option>
                          {clients.map((c: any) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
                        </select>
                      </td>
                      <td className="text-right">
                        <input type="number" step="0.01" className="w-20 px-1 py-1 text-xs border rounded text-right" value={editData.baseAmount} onChange={e => editField('baseAmount', e.target.value)} />
                      </td>
                      <td className="text-right">
                        <input type="number" step="0.01" className="w-16 px-1 py-1 text-xs border rounded text-right" value={editData.vatAmount} onChange={e => editField('vatAmount', e.target.value)} />
                      </td>
                      <td className="text-right">
                        <input type="number" step="0.01" className="w-20 px-1 py-1 text-xs border rounded text-right" value={editData.totalAmount} onChange={e => editField('totalAmount', e.target.value)} />
                      </td>
                      <td></td>
                      <td>
                        <div className="flex gap-1">
                          <Button size="sm" variant="primary" onClick={saveEdit}>Guardar</Button>
                          <Button size="sm" onClick={() => setEditId(null)}>Cancelar</Button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={inv.id} className={`${selectedIds.has(inv.id) ? 'bg-blue-50' : ''}${reviewCtx?.invoiceId === inv.id ? ' ring-2 ring-blue-400 bg-blue-50' : ''}`}>
                      <td>
                        <button onClick={() => toggleOne(inv.id)} className="text-slate-400 hover:text-slate-700">
                          {selectedIds.has(inv.id) ? <CheckSquare size={14} className="text-blue-600" /> : <Square size={14} />}
                        </button>
                      </td>
                      <td>
                        <Badge status={STATUS_BADGE[inv.status] ?? 'info'} label={STATUS_LABEL[inv.status] ?? inv.status} />
                        {inv.parseError && (
                          <span title={inv.parseError} className="ml-1 text-red-400 cursor-help"><AlertCircle size={11} /></span>
                        )}
                      </td>
                      <td className="text-slate-600 text-xs font-mono">{inv.invoiceNumber ?? '—'}</td>
                      <td className="text-slate-400 text-xs whitespace-nowrap">
                        {inv.date
                          ? new Date(inv.date).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })
                          : inv.issueMonth
                          ? `${String(inv.issueMonth).padStart(2, '0')}/${inv.issueYear}`
                          : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="text-slate-600 text-xs whitespace-nowrap">
                        {inv.month
                          ? <>
                              <span>{String(inv.month).padStart(2, '0')}/{inv.year}</span>
                              {inv.needsPeriodReview && (
                                <span title={`Revisión pendiente — fuente: ${inv.servicePeriodSource ?? 'desconocida'}`}
                                  className="ml-1 text-amber-500 cursor-help">!</span>
                              )}
                            </>
                          : <span className="text-red-400 font-medium">Sin fecha</span>}
                      </td>
                      <td className="text-slate-700 text-sm max-w-[10rem] truncate" title={inv.detectedClientName}>
                        {inv.detectedClientName ?? <span className="text-slate-300">—</span>}
                      </td>
                      <td className="text-slate-800 font-medium text-sm max-w-[10rem] truncate" title={inv.client?.displayName}>
                        {inv.client?.displayName ?? <span className="text-slate-300">Sin asociar</span>}
                      </td>
                      <td className="text-right font-semibold text-slate-900 text-sm">
                        {inv.baseAmount != null ? formatCurrency(inv.baseAmount) : <span className="text-slate-300">—</span>}
                      </td>
                      <td className="text-right text-slate-500 text-sm">{formatCurrency(inv.vatAmount)}</td>
                      <td className="text-right font-semibold text-slate-900 text-sm">{formatCurrency(inv.totalAmount)}</td>
                      <td className="text-xs text-slate-400">
                        {inv.confidence != null ? `${Math.round(inv.confidence * 100)}%` : '—'}
                      </td>
                      <td>
                        <div className="flex items-center gap-0.5">
                          {inv.status === 'pending' && (
                            <button onClick={() => patchInvoice(inv.id, { status: 'validated' })}
                              title="Validar" className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-600">
                              <CheckCircle size={13} />
                            </button>
                          )}
                          <button onClick={() => startEdit(inv)} title="Editar"
                            className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-500">
                            <Edit2 size={13} />
                          </button>
                          <button onClick={() => patchInvoice(inv.id, { status: 'ignored' })} title="Ignorar"
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400">
                            <XCircle size={13} />
                          </button>
                          <button onClick={() => deleteInvoice(inv.id)} title="Eliminar"
                            className="p-1.5 rounded-lg hover:bg-red-50 text-red-400">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Manual add */}
      <Card padding="md">
        <CardHeader><CardTitle>Añadir factura manualmente</CardTitle></CardHeader>
        <ManualInvoiceForm clients={clients} year={filterYear} onSaved={load} />
      </Card>
    </div>
  )
}

function ManualInvoiceForm({ clients, year, onSaved }: any) {
  const [form, setForm] = useState({
    clientId: '', invoiceNumber: '',
    month: '', year,
    baseAmount: '', vatAmount: '', totalAmount: '',
  })
  const [saving, setSaving] = useState(false)

  function field(k: string) {
    return (v: string) => {
      const next = { ...form, [k]: v }
      if (k === 'baseAmount' && v) {
        const base = parseFloat(v)
        if (!isNaN(base)) {
          next.vatAmount = (base * 0.21).toFixed(2)
          next.totalAmount = (base * 1.21).toFixed(2)
        }
      }
      setForm(next)
    }
  }

  async function save() {
    if (!form.clientId || !form.baseAmount || !form.month) return
    setSaving(true)
    await fetch('/api/facturas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: form.clientId,
        invoiceNumber: form.invoiceNumber || undefined,
        month: parseInt(form.month),
        year: parseInt(String(form.year)),
        baseAmount: parseFloat(form.baseAmount),
        vatAmount: parseFloat(form.vatAmount) || 0,
        totalAmount: parseFloat(form.totalAmount) || 0,
        status: 'validated',
        confidence: 1,
        source: 'manual',
      }),
    })
    setForm({ clientId: '', invoiceNumber: '', month: '', year, baseAmount: '', vatAmount: '', totalAmount: '' })
    setSaving(false)
    onSaved()
  }

  return (
    <div className="flex gap-3 flex-wrap items-end">
      <div>
        <label className="text-xs text-slate-500 block mb-1">Cliente *</label>
        <select className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white" value={form.clientId} onChange={e => field('clientId')(e.target.value)}>
          <option value="">Seleccionar cliente</option>
          {clients.map((c: any) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
        </select>
      </div>
      <div>
        <label className="text-xs text-slate-500 block mb-1">Nº Factura</label>
        <input className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-28" value={form.invoiceNumber} onChange={e => field('invoiceNumber')(e.target.value)} placeholder="220001" />
      </div>
      <div>
        <label className="text-xs text-slate-500 block mb-1">Mes *</label>
        <select className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white" value={form.month} onChange={e => field('month')(e.target.value)}>
          <option value="">—</option>
          {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
        </select>
      </div>
      <div>
        <label className="text-xs text-slate-500 block mb-1">Base (€) *</label>
        <input type="number" step="0.01" className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-28" placeholder="0.00" value={form.baseAmount} onChange={e => field('baseAmount')(e.target.value)} />
      </div>
      <div>
        <label className="text-xs text-slate-500 block mb-1">IVA (€)</label>
        <input type="number" step="0.01" className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-24" value={form.vatAmount} onChange={e => field('vatAmount')(e.target.value)} />
      </div>
      <div>
        <label className="text-xs text-slate-500 block mb-1">Total (€)</label>
        <input type="number" step="0.01" className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-28" value={form.totalAmount} onChange={e => field('totalAmount')(e.target.value)} />
      </div>
      <Button variant="primary" onClick={save} loading={saving} disabled={!form.clientId || !form.baseAmount || !form.month}>
        Añadir factura
      </Button>
    </div>
  )
}
