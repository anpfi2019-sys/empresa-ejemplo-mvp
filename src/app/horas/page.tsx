'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { Clock, Plus, Trash2, AlertCircle, Copy, CheckCheck } from 'lucide-react'
import { MONTH_NAMES, currentMonth, currentYear, formatNumber } from '@/lib/utils'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import { useReviewContext } from '@/lib/useReviewContext'
import ReviewBanner from '@/components/ui/ReviewBanner'

export default function HorasPage() {
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const [data, setData] = useState<{ assignments: any[]; clientsNeedingHours: any[] }>({ assignments: [], clientsNeedingHours: [] })
  const [clients, setClients] = useState<any[]>([])
  const [workers, setWorkers] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [newRow, setNewRow] = useState({ clientId: '', workerId: '', hours: '', weeklyHours: '', isTemporary: false, notes: '' })
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [patternMsg, setPatternMsg] = useState<string | null>(null)
  const reviewCtx = useReviewContext()
  const ctxApplied = useRef(false)

  const suggestedCount = data.assignments.filter((a: any) => a.status === 'suggested').length

  const load = useCallback(async () => {
    setLoading(true)
    const [hRes, cRes, wRes] = await Promise.all([
      fetch(`/api/horas?month=${month}&year=${year}`),
      fetch('/api/clientes'),
      fetch(`/api/trabajadoras`),
    ])
    setData(await hRes.json())
    setClients(await cRes.json())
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

  async function saveAssignment() {
    if (!newRow.clientId || !newRow.workerId || !newRow.hours) return
    setSaving(true)
    await fetch('/api/horas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...newRow, month, year, hours: parseFloat(newRow.hours), weeklyHours: newRow.weeklyHours ? parseFloat(newRow.weeklyHours) : undefined }),
    })
    setNewRow({ clientId: '', workerId: '', hours: '', weeklyHours: '', isTemporary: false, notes: '' })
    setAdding(false)
    setSaving(false)
    load()
  }

  async function generateFromPattern() {
    // Use January same year as source; if current month IS January use previous year December
    const sourceMonth = month === 1 ? 12 : 1
    const sourceYear = month === 1 ? year - 1 : year
    setGenerating(true)
    setPatternMsg(null)
    try {
      const res = await fetch('/api/horas/patterns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetMonth: month, targetYear: year, sourceMonth, sourceYear }),
      })
      const data = await res.json()
      if (!res.ok) { setPatternMsg(`Error: ${data.error}`); return }
      setPatternMsg(`${data.created} sugerencia${data.created !== 1 ? 's' : ''} generada${data.created !== 1 ? 's' : ''} desde ${sourceMonth}/${sourceYear}${data.needsReview > 0 ? ` · ${data.needsReview} requieren revisión` : ''}`)
      load()
    } finally {
      setGenerating(false)
    }
  }

  async function confirmAllSuggested() {
    setConfirming(true)
    setPatternMsg(null)
    try {
      const res = await fetch('/api/horas/patterns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, year }),
      })
      const data = await res.json()
      setPatternMsg(`${data.confirmed} asignación${data.confirmed !== 1 ? 'es' : ''} confirmada${data.confirmed !== 1 ? 's' : ''}`)
      load()
    } finally {
      setConfirming(false)
    }
  }

  async function deleteAssignment(id: string) {
    await fetch('/api/horas', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    load()
  }

  async function updateHours(id: string, hours: number) {
    const a = data.assignments.find(x => x.id === id)
    if (!a) return
    await fetch('/api/horas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: a.clientId, workerId: a.workerId, month, year, hours }),
    })
    load()
  }

  // Group assignments by client
  const byClient = data.assignments.reduce<Record<string, any[]>>((acc, a) => {
    const key = a.clientId
    if (!acc[key]) acc[key] = []
    acc[key].push(a)
    return acc
  }, {})

  return (
    <div className="space-y-6 p-4 animate-fade-in md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Horas trabajadas</h1>
          <p className="text-sm text-slate-500 mt-0.5">Horas reales por cliente y trabajadora</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 md:w-auto md:justify-end">
          <select value={month} onChange={e => setMonth(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select value={year} onChange={e => setYear(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <Button icon={Copy} variant="secondary" loading={generating} onClick={generateFromPattern}>
            Generar desde {month === 1 ? 'Dic anterior' : 'Enero'}
          </Button>
          {suggestedCount > 0 && (
            <Button icon={CheckCheck} variant="secondary" loading={confirming} onClick={confirmAllSuggested}>
              Confirmar {suggestedCount} sugerida{suggestedCount !== 1 ? 's' : ''}
            </Button>
          )}
          <Button icon={Plus} variant="primary" onClick={() => setAdding(true)}>Añadir horas</Button>
        </div>
      </div>

      {reviewCtx?.fromReview && <ReviewBanner issue={reviewCtx.issue} />}

      {patternMsg && (
        <div className="flex items-center gap-3 bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5">
          <CheckCheck size={14} className="text-blue-500 shrink-0" />
          <p className="text-sm text-blue-800">{patternMsg}</p>
          <button onClick={() => setPatternMsg(null)} className="ml-auto text-blue-400 hover:text-blue-600">
            <span className="text-xs">✕</span>
          </button>
        </div>
      )}

      {/* Missing hours alert */}
      {data.clientsNeedingHours.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-3">
          <AlertCircle size={16} className="text-amber-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-800">Clientes sin horas registradas este mes:</p>
            <p className="text-xs text-amber-700 mt-1">{data.clientsNeedingHours.map((c: any) => c.clientName).join(' · ')}</p>
            <p className="text-xs text-amber-600 mt-1">Los ratios por trabajadora no estarán completos hasta que se introduzcan las horas.</p>
          </div>
        </div>
      )}

      {/* Add form */}
      {adding && (
        <Card padding="md">
          <p className="text-sm font-semibold text-slate-700 mb-4">Nueva asignación de horas</p>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="text-xs text-slate-500 block mb-1">Cliente *</label>
              <select className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={newRow.clientId} onChange={e => setNewRow({ ...newRow, clientId: e.target.value })}>
                <option value="">Seleccionar...</option>
                {clients.map((c: any) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 block mb-1">Trabajadora *</label>
              <select className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={newRow.workerId} onChange={e => setNewRow({ ...newRow, workerId: e.target.value })}>
                <option value="">Seleccionar...</option>
                {workers.map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500 block mb-1">Horas mensuales *</label>
              <input type="number" step="0.1" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="0.0" value={newRow.hours} onChange={e => setNewRow({ ...newRow, hours: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-500 block mb-1">Horas semanales</label>
              <input type="number" step="0.5" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="0.0" value={newRow.weeklyHours} onChange={e => setNewRow({ ...newRow, weeklyHours: e.target.value })} />
            </div>
          </div>
          <div className="flex items-center gap-4 mt-3">
            <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
              <input type="checkbox" checked={newRow.isTemporary} onChange={e => setNewRow({ ...newRow, isTemporary: e.target.checked })}
                className="rounded" />
              Sustitución temporal
            </label>
            <input className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none"
              placeholder="Observaciones (opcional)" value={newRow.notes} onChange={e => setNewRow({ ...newRow, notes: e.target.value })} />
            <Button variant="primary" onClick={saveAssignment} loading={saving}
              disabled={!newRow.clientId || !newRow.workerId || !newRow.hours}>
              Guardar
            </Button>
            <Button onClick={() => setAdding(false)}>Cancelar</Button>
          </div>
        </Card>
      )}

      {/* Assignments by client */}
      {loading ? (
        <p className="text-sm text-slate-400 text-center py-10">Cargando...</p>
      ) : Object.keys(byClient).length === 0 ? (
        <EmptyState icon={Clock} title="Sin horas registradas este mes"
          description="Añade las horas reales de cada trabajadora por cliente para calcular los ratios correctamente."
          action={<Button icon={Plus} variant="primary" onClick={() => setAdding(true)}>Añadir horas</Button>} />
      ) : (
        <div className="space-y-3">
          {Object.entries(byClient).map(([clientId, assignments]) => {
            const clientName = assignments[0]?.client?.displayName ?? '?'
            const totalHours = assignments.reduce((s, a) => s + (a.hours ?? 0), 0)
            return (
              <Card key={clientId} padding="none" className={reviewCtx?.clientId === clientId ? 'ring-2 ring-blue-400' : ''}>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/50 px-4 py-3 md:px-5">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{clientName}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{formatNumber(totalHours, 1)} h totales este mes</p>
                  </div>
                  <Button icon={Plus} size="sm" onClick={() => {
                    setNewRow({ ...newRow, clientId })
                    setAdding(true)
                  }}>
                    Añadir trabajadora
                  </Button>
                </div>
                <div className="overflow-x-auto">
                <table className="data-table min-w-[680px]">
                  <thead>
                    <tr>
                      <th>Trabajadora</th>
                      <th>Horas semanales</th>
                      <th>Horas mensuales</th>
                      <th>Tipo</th>
                      <th>Notas</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignments.map((a: any) => (
                      <tr key={a.id}>
                        <td className="font-medium text-slate-800">{a.worker?.name ?? '—'}</td>
                        <td className="text-slate-500">{a.weeklyHours ?? '—'} h/sem</td>
                        <td>
                          <InlineHoursInput value={a.hours} onChange={v => updateHours(a.id, v)} />
                        </td>
                        <td>
                          {a.status === 'suggested'
                            ? <span className="text-xs bg-violet-50 text-violet-700 border border-violet-200 rounded-full px-2 py-0.5">Sugerida</span>
                            : a.isTemporary
                              ? <span className="text-xs bg-amber-50 text-amber-700 border border-amber-200 rounded-full px-2 py-0.5">Temporal</span>
                              : <span className="text-xs text-slate-400">Habitual</span>}
                        </td>
                        <td className="text-slate-400 text-xs">{a.notes ?? '—'}</td>
                        <td>
                          <button onClick={() => deleteAssignment(a.id)}
                            className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 transition-colors">
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      {/* Total summary */}
      {data.assignments.length > 0 && (
        <Card padding="md">
          <div className="flex items-center justify-between">
            <p className="text-sm text-slate-600">Total horas registradas en {MONTH_NAMES[month - 1]} {year}</p>
            <p className="text-lg font-700 text-slate-900">
              {formatNumber(data.assignments.reduce((s, a) => s + (a.hours ?? 0), 0), 1)} h
            </p>
          </div>
        </Card>
      )}
    </div>
  )
}

function InlineHoursInput({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState(String(value ?? ''))

  if (editing) {
    return (
      <input
        type="number" step="0.1" autoFocus
        className="w-20 px-2 py-1 text-sm border border-blue-400 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
        value={val}
        onChange={e => setVal(e.target.value)}
        onBlur={() => { setEditing(false); const n = parseFloat(val); if (!isNaN(n)) onChange(n) }}
        onKeyDown={e => { if (e.key === 'Enter') { setEditing(false); const n = parseFloat(val); if (!isNaN(n)) onChange(n) } }}
      />
    )
  }
  return (
    <button onClick={() => setEditing(true)}
      className="font-semibold text-slate-900 hover:text-blue-600 hover:underline transition-colors">
      {value ?? '—'} h
    </button>
  )
}
