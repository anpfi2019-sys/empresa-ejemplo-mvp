'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { Receipt, Upload, Plus, Edit2, Save, X, CheckCircle, AlertCircle } from 'lucide-react'
import { formatCurrency, MONTH_NAMES, currentMonth, currentYear } from '@/lib/utils'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import EmptyState from '@/components/ui/EmptyState'
import { useReviewContext } from '@/lib/useReviewContext'
import ReviewBanner from '@/components/ui/ReviewBanner'

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente', validated: 'Validada', error: 'Error', duplicate: 'Duplicada', ignored: 'Ignorada',
}

export default function NominasPage() {
  const [payrolls, setPayrolls] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [uploadResults, setUploadResults] = useState<any[]>([])
  const [editId, setEditId] = useState<string | null>(null)
  const [editData, setEditData] = useState<any>({})
  const [showManual, setShowManual] = useState(false)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const reviewCtx = useReviewContext()
  const ctxApplied = useRef(false)

  const load = useCallback(async () => {
    setLoading(true)
    const [pRes, wRes] = await Promise.all([
      fetch(`/api/nominas?month=${month}&year=${year}`),
      fetch('/api/trabajadoras'),
    ])
    setPayrolls(await pRes.json())
    setWorkers(await wRes.json())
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

  async function uploadFiles(files: FileList) {
    setUploading(true); setUploadResults([])
    const fd = new FormData()
    Array.from(files).forEach(f => fd.append('files', f))
    const res = await fetch('/api/nominas', { method: 'POST', body: fd })
    const data = await res.json()
    setUploadResults(data.results ?? [])
    setUploading(false); load()
  }

  async function saveEdit() {
    await fetch('/api/nominas', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: editId,
        ...editData,
        salaryAmount: parseFloat(editData.salaryAmount) || null,
        socialSecurityAmount: parseFloat(editData.socialSecurityAmount) || null,
        totalCompanyCost: parseFloat(editData.totalCompanyCost) || null,
        month: parseInt(editData.month),
        year: parseInt(editData.year),
      }),
    })
    setEditId(null); load()
  }

  const totalCost = payrolls.filter(p => p.status === 'validated').reduce((s, p) => s + (p.totalCompanyCost ?? 0), 0)
  const pendingCount = payrolls.filter(p => p.status === 'pending').length
  const missingCostCount = payrolls.filter(p => p.status !== 'ignored' && !p.totalCompanyCost).length

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Nóminas</h1>
          <p className="text-sm text-slate-500 mt-0.5">Coste empresa por trabajadora</p>
        </div>
        <div className="flex gap-2">
          <select value={month} onChange={e => setMonth(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select value={year} onChange={e => setYear(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {reviewCtx?.fromReview && <ReviewBanner issue={reviewCtx.issue} />}

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Coste total empresa</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(totalCost)}</p>
          <p className="text-xs text-slate-400 mt-0.5">{payrolls.filter(p => p.status === 'validated').length} nóminas validadas</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Pendientes de revisar</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{pendingCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Sin coste empresa</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{missingCostCount}</p>
          {missingCostCount > 0 && <p className="text-xs text-slate-500 mt-0.5">Los ratios no estarán completos</p>}
        </div>
      </div>

      {/* Upload */}
      <Card padding="md">
        <p className="text-sm font-semibold text-slate-700 mb-3">Subir nóminas en PDF</p>
        <div
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${dragging ? 'border-blue-400 bg-blue-50' : 'border-slate-200 hover:border-slate-300'}`}
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); e.dataTransfer.files.length && uploadFiles(e.dataTransfer.files) }}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={20} className="text-slate-400 mx-auto mb-2" />
          <p className="text-sm text-slate-600 font-medium">Arrastra PDFs aquí o haz clic para seleccionar</p>
          <p className="text-xs text-slate-400 mt-1">La app intentará detectar la trabajadora y el coste empresa</p>
        </div>
        <input ref={fileRef} type="file" accept=".pdf" multiple className="hidden"
          onChange={e => e.target.files?.length && uploadFiles(e.target.files)} />
        {uploading && <p className="text-sm text-blue-600 mt-3 text-center">Procesando nóminas...</p>}
        {uploadResults.length > 0 && (
          <div className="mt-3 space-y-2">
            {uploadResults.map((r, i) => (
              <div key={i} className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg ${r.status === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
                {r.status === 'ok' ? <CheckCircle size={13} /> : <AlertCircle size={13} />}
                <span className="font-medium">{r.name}</span>
                <span>{r.status === 'ok' ? `Confianza ${Math.round((r.confidence ?? 0) * 100)}%` : r.message}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Table */}
      <Card padding="none">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <p className="text-sm font-semibold text-slate-700">Nóminas registradas</p>
          <Button icon={Plus} size="sm" onClick={() => setShowManual(true)}>Añadir manualmente</Button>
        </div>

        {showManual && (
          <div className="p-4 bg-slate-50 border-b border-slate-100">
            <ManualPayrollForm workers={workers} month={month} year={year} onSaved={() => { setShowManual(false); load() }} onCancel={() => setShowManual(false)} />
          </div>
        )}

        {loading ? (
          <p className="text-sm text-slate-400 text-center py-10">Cargando...</p>
        ) : payrolls.length === 0 ? (
          <EmptyState icon={Receipt} title="Sin nóminas este mes"
            description="Sube PDFs o añade los datos manualmente." />
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Estado</th>
                <th>Trabajadora</th>
                <th>Mes</th>
                <th className="text-right">Salario</th>
                <th className="text-right">SS empresa</th>
                <th className="text-right">Coste total</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {payrolls.map(p =>
                editId === p.id ? (
                  <tr key={p.id} className="bg-blue-50">
                    <td><Badge status="info" label="Editando" /></td>
                    <td>
                      <select className="w-36 px-2 py-1 text-xs border rounded" value={editData.workerId ?? ''}
                        onChange={e => setEditData({ ...editData, workerId: e.target.value })}>
                        <option value="">Sin asignar</option>
                        {workers.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <select className="w-24 px-2 py-1 text-xs border rounded" value={editData.month}
                        onChange={e => setEditData({ ...editData, month: e.target.value })}>
                        {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
                      </select>
                    </td>
                    <td className="text-right"><input type="number" className="w-24 px-2 py-1 text-xs border rounded text-right" value={editData.salaryAmount ?? ''} onChange={e => setEditData({ ...editData, salaryAmount: e.target.value })} /></td>
                    <td className="text-right"><input type="number" className="w-24 px-2 py-1 text-xs border rounded text-right" value={editData.socialSecurityAmount ?? ''} onChange={e => setEditData({ ...editData, socialSecurityAmount: e.target.value })} /></td>
                    <td className="text-right"><input type="number" className="w-28 px-2 py-1 text-xs border rounded text-right" value={editData.totalCompanyCost ?? ''} onChange={e => setEditData({ ...editData, totalCompanyCost: e.target.value })} /></td>
                    <td>
                      <div className="flex gap-1">
                        <Button size="sm" variant="primary" icon={Save} onClick={saveEdit}>Guardar</Button>
                        <Button size="sm" icon={X} onClick={() => setEditId(null)}>Cancelar</Button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  <tr key={p.id} className={`${(reviewCtx?.payrollId === p.id || (!!reviewCtx?.workerId && reviewCtx?.workerId === p.workerId)) ? ' ring-2 ring-blue-400 bg-blue-50' : ''}`}>
                    <td><Badge status={p.status as any} label={STATUS_LABEL[p.status] ?? p.status} /></td>
                    <td className="font-medium text-slate-800">{p.worker?.name ?? p.detectedWorkerName ?? '—'}</td>
                    <td className="text-slate-500 text-xs">{MONTH_NAMES[(p.month ?? 1) - 1]} {p.year}</td>
                    <td className="text-right text-slate-600">{formatCurrency(p.salaryAmount)}</td>
                    <td className="text-right text-slate-600">{formatCurrency(p.socialSecurityAmount)}</td>
                    <td className="text-right font-semibold text-slate-900">
                      {p.totalCompanyCost ? formatCurrency(p.totalCompanyCost) : (
                        <span className="text-amber-600 text-xs font-medium">Falta dato</span>
                      )}
                    </td>
                    <td>
                      <div className="flex gap-1">
                        {p.status === 'pending' && (
                          <button onClick={async () => {
                            await fetch('/api/nominas', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: p.id, status: 'validated' }) })
                            load()
                          }} className="p-1.5 rounded-lg hover:bg-emerald-50 text-emerald-600 transition-colors" title="Validar">
                            <CheckCircle size={14} />
                          </button>
                        )}
                        <button onClick={() => { setEditId(p.id); setEditData({ workerId: p.workerId ?? '', month: p.month, year: p.year, salaryAmount: p.salaryAmount ?? '', socialSecurityAmount: p.socialSecurityAmount ?? '', totalCompanyCost: p.totalCompanyCost ?? '', status: p.status }) }}
                          className="p-1.5 rounded-lg hover:bg-blue-50 text-blue-600 transition-colors" title="Editar">
                          <Edit2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}

function ManualPayrollForm({ workers, month, year, onSaved, onCancel }: any) {
  const [form, setForm] = useState({ workerId: '', month, year, salaryAmount: '', socialSecurityAmount: '', totalCompanyCost: '' })
  const [saving, setSaving] = useState(false)

  async function save() {
    if (!form.workerId) return
    setSaving(true)
    await fetch('/api/nominas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, salaryAmount: +form.salaryAmount || null, socialSecurityAmount: +form.socialSecurityAmount || null, totalCompanyCost: +form.totalCompanyCost || null, status: 'validated' }),
    })
    setSaving(false); onSaved()
  }

  return (
    <div className="flex flex-wrap gap-3 items-end">
      <div>
        <label className="text-xs text-slate-500 block mb-1">Trabajadora *</label>
        <select className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white" value={form.workerId} onChange={e => setForm({ ...form, workerId: e.target.value })}>
          <option value="">Seleccionar</option>
          {workers.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
        </select>
      </div>
      <div>
        <label className="text-xs text-slate-500 block mb-1">Mes</label>
        <select className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white" value={form.month} onChange={e => setForm({ ...form, month: +e.target.value })}>
          {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
        </select>
      </div>
      {[{ k: 'salaryAmount', label: 'Salario (€)' }, { k: 'socialSecurityAmount', label: 'SS empresa (€)' }, { k: 'totalCompanyCost', label: 'Coste total (€) *' }].map(({ k, label }) => (
        <div key={k}>
          <label className="text-xs text-slate-500 block mb-1">{label}</label>
          <input type="number" className="px-3 py-2 text-sm border border-slate-200 rounded-lg w-28" placeholder="0.00"
            value={(form as any)[k]} onChange={e => setForm({ ...form, [k]: e.target.value })} />
        </div>
      ))}
      <Button variant="primary" onClick={save} loading={saving} disabled={!form.workerId}>Guardar</Button>
      <Button onClick={onCancel}>Cancelar</Button>
    </div>
  )
}
