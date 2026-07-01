'use client'

import { useState, useEffect, useCallback } from 'react'
import { ArrowLeft, Edit2, Save, X, UserCog, Users2 } from 'lucide-react'
import { formatCurrency, formatNumber, MONTH_NAMES, currentMonth, currentYear } from '@/lib/utils'
import Card, { CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Badge from '@/components/ui/Badge'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { resolveClientAssignment, monthIndex } from '@/lib/client-assignments'

const APPLY_MODES = [
  { value: 'this_month',       label: 'Solo este mes',                  hint: 'Crea/actualiza la asignación solo de ese mes. No cambia la habitual.' },
  { value: 'from_now',         label: 'Desde este mes en adelante',     hint: 'Actualiza la trabajadora habitual desde ese mes. No modifica meses anteriores.' },
  { value: 'temp_substitution',label: 'Sustitución temporal',           hint: 'La sustituta cubre solo el rango indicado. La habitual se mantiene.' },
  { value: 'fixed_change',     label: 'Cambio fijo',                    hint: 'Cierra la habitual anterior y crea una nueva desde ese mes.' },
  { value: 'reinforcement',    label: 'Refuerzo / segunda trabajadora', hint: 'Añade una segunda trabajadora ese mes. Reparte horas manualmente.' },
]

export default function ClienteDetallePage() {
  const params = useParams<{ id: string }>()
  const [client, setClient] = useState<any>(null)
  const [workers, setWorkers] = useState<any[]>([])
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ displayName: '', notes: '' })

  // Vista: mes concreto o todo el año
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const isAnnual = month === 0

  // Formulario de asignación
  const [showAssign, setShowAssign] = useState(false)
  const [saving, setSaving] = useState(false)
  const [assignMsg, setAssignMsg] = useState<string | null>(null)
  const [assignErr, setAssignErr] = useState<string | null>(null)
  const [af, setAf] = useState({
    mode: 'from_now',
    primaryWorkerId: '',
    substituteWorkerId: '',
    reinforcementWorkerId: '',
    weeklyHours: '',
    monthlyHours: '',
    hours: '',
    fromMonth: currentMonth(),
    fromYear: currentYear(),
    toMonth: currentMonth(),
    toYear: currentYear(),
    notes: '',
  })

  const loadClient = useCallback(() => {
    fetch(`/api/clientes/${params.id}`).then(r => r.json()).then(d => {
      setClient(d)
      setForm({ displayName: d.displayName, notes: d.notes ?? '' })
    })
  }, [params.id])

  useEffect(() => { loadClient() }, [loadClient])
  useEffect(() => { fetch('/api/trabajadoras').then(r => r.json()).then(d => Array.isArray(d) && setWorkers(d)) }, [])

  async function save() {
    await fetch(`/api/clientes/${params.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    setClient({ ...client, ...form })
    setEditing(false)
  }

  async function applyAssignment() {
    setSaving(true); setAssignMsg(null); setAssignErr(null)
    try {
      const res = await fetch(`/api/clientes/${params.id}/asignacion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(af),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setAssignErr(data.error ?? `Error ${res.status}`); return }
      setAssignMsg(data.message ?? 'Asignación aplicada.')
      loadClient()
    } catch (e) {
      setAssignErr(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  if (!client) return <div className="p-6 text-sm text-slate-400">Cargando...</div>

  const defaults = client.defaultAssignments ?? []
  const allInvoices = client.invoices ?? []
  const allAssignments = client.workAssignments ?? []

  // Periodo seleccionado
  const periodInvoices = isAnnual
    ? allInvoices.filter((i: any) => i.year === year)
    : allInvoices.filter((i: any) => i.month === month && i.year === year)
  const periodAssignments = isAnnual
    ? allAssignments.filter((a: any) => a.year === year)
    : allAssignments.filter((a: any) => a.month === month && a.year === year)

  const income = periodInvoices.filter((i: any) => i.status === 'validated').reduce((s: number, i: any) => s + (i.baseAmount ?? 0), 0)
  const hours = periodAssignments.reduce((s: number, a: any) => s + (a.hours ?? 0), 0)
  const incomePerHour = hours > 0 ? income / hours : null

  // Trabajadora habitual "actual": resolvemos para el mes seleccionado (o el actual si es anual)
  const resolveMonth = isAnnual ? (year === currentYear() ? currentMonth() : 12) : month
  const resolved = resolveClientAssignment(defaults, resolveMonth, year)

  // Cambios programados: filas con inicio en el futuro respecto a hoy
  const todayIdx = monthIndex(currentMonth(), currentYear())
  const scheduled = defaults
    .filter((d: any) => d.status === 'active' && monthIndex(d.effectiveFromMonth, d.effectiveFromYear) > todayIdx)
    .sort((a: any, b: any) => monthIndex(a.effectiveFromMonth, a.effectiveFromYear) - monthIndex(b.effectiveFromMonth, b.effectiveFromYear))

  // Trabajadoras que han trabajado en el año (de WorkAssignment)
  const yearWorkers = [...new Set(
    allAssignments.filter((a: any) => a.year === year).map((a: any) => a.worker?.name).filter(Boolean)
  )] as string[]

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center gap-3">
        <Link href="/clientes" className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors">
          <ArrowLeft size={16} />
        </Link>
        <div className="flex-1">
          {editing ? (
            <input
              className="text-xl font-700 bg-white border border-slate-300 rounded-lg px-3 py-1 w-full max-w-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={form.displayName}
              onChange={e => setForm({ ...form, displayName: e.target.value })}
            />
          ) : (
            <h1 className="text-xl font-700 text-slate-900">{client.displayName}</h1>
          )}
          <p className="text-sm text-slate-500 mt-0.5">Ficha de cliente · {isAnnual ? `vista anual ${year}` : `${MONTH_NAMES[month - 1]} ${year}`}</p>
        </div>
        <div className="flex gap-2">
          <select value={month} onChange={e => setMonth(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none">
            <option value={0}>Todo el año</option>
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select value={year} onChange={e => setYear(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          {editing ? (
            <>
              <Button icon={Save} variant="primary" onClick={save}>Guardar</Button>
              <Button icon={X} onClick={() => setEditing(false)}>Cancelar</Button>
            </>
          ) : (
            <Button icon={Edit2} onClick={() => setEditing(true)}>Editar</Button>
          )}
        </div>
      </div>

      {/* Resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{isAnnual ? 'Facturación año' : 'Facturación mes'}</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(income)}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{isAnnual ? 'Facturas año' : 'Facturas mes'}</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{periodInvoices.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{isAnnual ? 'Horas año' : 'Horas mes'}</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{hours > 0 ? `${formatNumber(hours, 1)} h` : '—'}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Ingreso / hora</p>
          <p className="text-xl font-700 text-slate-900 mt-1">{incomePerHour != null ? formatCurrency(incomePerHour) : '—'}</p>
        </div>
      </div>

      {/* Asignación habitual actual */}
      <Card padding="md">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <UserCog size={16} className="text-blue-500" />
            <CardTitle>Asignación de trabajadoras</CardTitle>
          </div>
          <Button icon={Edit2} size="sm" onClick={() => { setShowAssign(!showAssign); setAssignMsg(null); setAssignErr(null) }}>
            {showAssign ? 'Cerrar' : 'Editar asignación'}
          </Button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Trabajadora habitual</p>
            <p className="text-base font-600 text-slate-900 mt-1">{resolved.primaryWorker?.name ?? <span className="text-slate-300">Sin asignar</span>}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Sustituta</p>
            <p className="text-base font-600 text-slate-900 mt-1">{resolved.substituteWorker?.name ?? <span className="text-slate-300">—</span>}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Horas habituales</p>
            <p className="text-base font-600 text-slate-900 mt-1">
              {resolved.weeklyHoursDefault != null ? `${resolved.weeklyHoursDefault} h/sem` : resolved.monthlyHoursDefault != null ? `${resolved.monthlyHoursDefault} h/mes` : <span className="text-slate-300">—</span>}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Sustituta temporal ({MONTH_NAMES[resolveMonth - 1]?.slice(0, 3)})</p>
            <p className="text-base font-600 mt-1">
              {resolved.temporarySubstitute
                ? <span className="text-amber-700">{resolved.temporarySubstitute.name}</span>
                : <span className="text-slate-300">—</span>}
            </p>
          </div>
        </div>

        {/* Cambios programados */}
        {scheduled.length > 0 && (
          <div className="mt-4 pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Cambios programados</p>
            <div className="space-y-1.5">
              {scheduled.map((d: any) => (
                <div key={d.id} className="flex items-center gap-2 text-sm text-slate-600">
                  <span className="text-xs bg-slate-100 text-slate-600 rounded-full px-2 py-0.5">{MONTH_NAMES[d.effectiveFromMonth - 1]?.slice(0, 3)} {d.effectiveFromYear}</span>
                  <span>
                    {d.kind === 'temporary_substitution'
                      ? `Sustitución temporal: ${d.substituteWorker?.name ?? '—'}${d.effectiveToMonth ? ` (hasta ${MONTH_NAMES[d.effectiveToMonth - 1]?.slice(0, 3)} ${d.effectiveToYear})` : ''}`
                      : `Habitual: ${d.primaryWorker?.name ?? '—'}${d.substituteWorker ? ` · sustituta ${d.substituteWorker.name}` : ''}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Formulario de edición de asignación */}
        {showAssign && (
          <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Aplicar cambio</label>
              <select
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={af.mode}
                onChange={e => setAf({ ...af, mode: e.target.value })}
              >
                {APPLY_MODES.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
              <p className="text-xs text-slate-400 mt-1">{APPLY_MODES.find(m => m.value === af.mode)?.hint}</p>
            </div>

            {/* Trabajadora principal / refuerzo */}
            {af.mode !== 'temp_substitution' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {af.mode === 'reinforcement' ? 'Trabajadora de refuerzo' : af.mode === 'this_month' ? 'Trabajadora (este mes)' : 'Trabajadora habitual'}
                </label>
                <select
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={af.mode === 'reinforcement' ? af.reinforcementWorkerId : af.primaryWorkerId}
                  onChange={e => af.mode === 'reinforcement' ? setAf({ ...af, reinforcementWorkerId: e.target.value }) : setAf({ ...af, primaryWorkerId: e.target.value })}
                >
                  <option value="">— Elegir trabajadora —</option>
                  {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
            )}

            {/* Sustituta */}
            {(af.mode === 'from_now' || af.mode === 'fixed_change' || af.mode === 'temp_substitution') && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {af.mode === 'temp_substitution' ? 'Trabajadora sustituta (temporal)' : 'Trabajadora sustituta (opcional)'}
                </label>
                <select
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={af.substituteWorkerId}
                  onChange={e => setAf({ ...af, substituteWorkerId: e.target.value })}
                >
                  <option value="">— {af.mode === 'temp_substitution' ? 'Elegir sustituta' : 'Sin sustituta'} —</option>
                  {workers.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              </div>
            )}

            {/* Horas */}
            <div className="grid grid-cols-2 gap-2">
              {(af.mode === 'from_now' || af.mode === 'fixed_change') ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Horas semanales</label>
                    <input type="number" step="0.5" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      value={af.weeklyHours} onChange={e => setAf({ ...af, weeklyHours: e.target.value })} placeholder="Ej: 5" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Horas mensuales</label>
                    <input type="number" step="0.5" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      value={af.monthlyHours} onChange={e => setAf({ ...af, monthlyHours: e.target.value })} placeholder="Ej: 21" />
                  </div>
                </>
              ) : (af.mode === 'this_month' || af.mode === 'reinforcement') ? (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Horas del mes</label>
                  <input type="number" step="0.5" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={af.hours} onChange={e => setAf({ ...af, hours: e.target.value })} placeholder="Ej: 21" />
                </div>
              ) : null}
            </div>

            {/* Mes/año desde */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{af.mode === 'temp_substitution' ? 'Desde (mes)' : 'Aplica desde (mes)'}</label>
                <select className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={af.fromMonth} onChange={e => setAf({ ...af, fromMonth: +e.target.value })}>
                  {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Año</label>
                <input type="number" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={af.fromYear} onChange={e => setAf({ ...af, fromYear: +e.target.value })} />
              </div>
            </div>

            {/* Mes/año hasta (solo sustitución temporal) */}
            {af.mode === 'temp_substitution' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Hasta (mes)</label>
                  <select className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={af.toMonth} onChange={e => setAf({ ...af, toMonth: +e.target.value })}>
                    {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Año</label>
                  <input type="number" className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    value={af.toYear} onChange={e => setAf({ ...af, toYear: +e.target.value })} />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Notas</label>
              <input className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={af.notes} onChange={e => setAf({ ...af, notes: e.target.value })} placeholder="Observaciones del cambio" />
            </div>

            {assignErr && <div className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{assignErr}</div>}
            {assignMsg && <div className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2">{assignMsg}</div>}

            <div className="flex justify-end">
              <Button variant="primary" onClick={applyAssignment} loading={saving}>Aplicar cambio</Button>
            </div>
          </div>
        )}
      </Card>

      {editing && (
        <Card padding="md">
          <p className="text-sm font-semibold text-slate-700 mb-3">Observaciones</p>
          <textarea
            rows={3}
            className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Notas internas sobre este cliente..."
            value={form.notes}
            onChange={e => setForm({ ...form, notes: e.target.value })}
          />
        </Card>
      )}

      {client.notes && !editing && (
        <Card padding="md">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Observaciones</p>
          <p className="text-sm text-slate-700">{client.notes}</p>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card padding="none">
          <div className="p-4 border-b border-slate-100">
            <CardTitle>Facturas {isAnnual ? year : `${MONTH_NAMES[month - 1]} ${year}`}</CardTitle>
          </div>
          {periodInvoices.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">Sin facturas en este periodo</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr><th>Mes</th><th>Nº Factura</th><th>Estado</th><th className="text-right">Base</th></tr>
              </thead>
              <tbody>
                {periodInvoices.map((inv: any) => (
                  <tr key={inv.id}>
                    <td className="text-slate-600 text-xs">{inv.month ? `${MONTH_NAMES[inv.month - 1]?.slice(0, 3)} ${inv.year}` : '—'}</td>
                    <td className="text-slate-500 text-xs">{inv.invoiceNumber ?? '—'}</td>
                    <td><Badge status={inv.status as any} label={inv.status === 'validated' ? 'Validada' : inv.status === 'pending' ? 'Pendiente' : inv.status} /></td>
                    <td className="text-right font-semibold text-slate-900">{formatCurrency(inv.baseAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card padding="none">
          <div className="p-4 border-b border-slate-100">
            <CardTitle>Horas y asignaciones {isAnnual ? year : `${MONTH_NAMES[month - 1]} ${year}`}</CardTitle>
          </div>
          {periodAssignments.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">Sin asignaciones de horas en este periodo</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr><th>Mes</th><th>Trabajadora</th><th className="text-right">Horas</th></tr>
              </thead>
              <tbody>
                {periodAssignments.sort((a: any, b: any) => a.month - b.month).map((a: any) => (
                  <tr key={a.id}>
                    <td className="text-slate-600 text-xs">{MONTH_NAMES[a.month - 1]?.slice(0, 3)} {a.year}</td>
                    <td className="font-medium text-slate-800">{a.worker?.name ?? '—'}</td>
                    <td className="text-right font-semibold text-slate-900">{a.hours != null ? formatNumber(a.hours, 1) : '—'} h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      {/* Trabajadoras del año */}
      {isAnnual && yearWorkers.length > 0 && (
        <Card padding="md">
          <div className="flex items-center gap-2 mb-3">
            <Users2 size={15} className="text-slate-500" />
            <CardTitle>Trabajadoras en {year}</CardTitle>
          </div>
          <div className="flex gap-2 flex-wrap">
            {yearWorkers.map(w => (
              <span key={w} className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full">{w}</span>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
