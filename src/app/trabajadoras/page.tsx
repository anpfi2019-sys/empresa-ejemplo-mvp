'use client'

import { useState, useEffect, useCallback } from 'react'
import { UserCheck, Plus, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react'
import { formatCurrency, formatPercent, formatNumber, MONTH_NAMES, currentMonth, currentYear } from '@/lib/utils'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import Link from 'next/link'

export default function TrabajadorasPage() {
  const [workers, setWorkers] = useState<any[]>([])
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/trabajadoras?month=${month}&year=${year}`)
    setWorkers(await res.json())
    setLoading(false)
  }, [month, year])

  useEffect(() => { load() }, [load])

  async function createWorker() {
    if (!newName.trim()) return
    setSaving(true)
    await fetch('/api/trabajadoras', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim() }),
    })
    setNewName(''); setShowNew(false); setSaving(false); load()
  }

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Trabajadoras</h1>
          <p className="text-sm text-slate-500 mt-0.5">Rendimiento individual por mes</p>
        </div>
        <div className="flex gap-2">
          <select value={month} onChange={e => setMonth(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select value={year} onChange={e => setYear(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <Button icon={Plus} variant="primary" onClick={() => setShowNew(true)}>Nueva trabajadora</Button>
        </div>
      </div>

      {showNew && (
        <Card padding="md">
          <p className="text-sm font-semibold text-slate-700 mb-3">Añadir trabajadora</p>
          <div className="flex gap-3">
            <input className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="Nombre de la trabajadora" value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && createWorker()} autoFocus />
            <Button variant="primary" onClick={createWorker} loading={saving}>Crear</Button>
            <Button onClick={() => setShowNew(false)}>Cancelar</Button>
          </div>
        </Card>
      )}

      {loading ? (
        <p className="text-sm text-slate-400 text-center py-10">Cargando...</p>
      ) : workers.length === 0 ? (
        <EmptyState icon={UserCheck} title="Sin trabajadoras" description="Añade trabajadoras para empezar a registrar horas y calcular ratios." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
          {workers.map(w => <WorkerCard key={w.id} worker={w} month={month} year={year} />)}
        </div>
      )}
    </div>
  )
}

function WorkerCard({ worker: w, month, year }: { worker: any; month: number; year: number }) {
  const hasIncome = w.generatedIncome != null && w.generatedIncome > 0
  const hasCost = w.companyCost != null && w.companyCost > 0
  const hasHours = w.hours != null && w.hours > 0
  const missingData = !hasCost || !hasHours

  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-card p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <p className="text-base font-700 text-slate-900">{w.name}</p>
          <p className="text-xs text-slate-400 mt-0.5">{MONTH_NAMES[month - 1]} {year}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full shrink-0 ${w.status === 'active' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
          <span className="text-xs font-medium text-slate-700">{w.status === 'active' ? 'Activa' : 'Inactiva'}</span>
        </div>
      </div>

      {missingData && (
        <div className="flex items-center gap-1.5 text-xs text-slate-600 py-0.5">
          <AlertCircle size={12} className="text-amber-500 shrink-0" />
          {!hasCost && !hasHours ? 'Faltan horas y nómina' : !hasCost ? 'Falta coste empresa' : 'Sin horas registradas'}
        </div>
      )}

      {/* Key metrics */}
      <div className="grid grid-cols-2 gap-3">
        <Metric label="Horas mes" value={hasHours ? `${formatNumber(w.hours, 1)} h` : '—'} />
        <Metric label="Coste empresa" value={hasCost ? formatCurrency(w.companyCost) : '—'} />
        <Metric label="Ingresos generados" value={hasIncome ? formatCurrency(w.generatedIncome) : '—'} highlight />
        <Metric label="Margen bruto" value={w.margin != null ? formatCurrency(w.margin) : '—'}
          positive={w.margin != null && w.margin > 0} />
      </div>

      {/* Margin bar */}
      {hasIncome && hasCost && (
        <div>
          <div className="flex justify-between text-xs text-slate-500 mb-1.5">
            <span>Margen bruto</span>
            <span className={`font-semibold ${(w.marginPct ?? 0) > 0 ? 'text-emerald-600' : 'text-red-500'}`}>
              {w.marginPct != null ? formatPercent(w.marginPct) : '—'}
            </span>
          </div>
          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${(w.marginPct ?? 0) > 0 ? 'bg-emerald-400' : 'bg-red-400'}`}
              style={{ width: `${Math.min(100, Math.abs((w.marginPct ?? 0) * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Per-hour rates */}
      {(w.incomePerHour || w.costPerHour) && (
        <div className="flex gap-3 pt-1 border-t border-slate-50">
          {w.incomePerHour && (
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <TrendingUp size={12} className="text-emerald-500" />
              <span>{formatCurrency(w.incomePerHour)}/h ingreso</span>
            </div>
          )}
          {w.costPerHour && (
            <div className="flex items-center gap-1.5 text-xs text-slate-600">
              <TrendingDown size={12} className="text-slate-400" />
              <span>{formatCurrency(w.costPerHour)}/h coste</span>
            </div>
          )}
        </div>
      )}

      {/* Clients */}
      {w.workAssignments?.length > 0 && (
        <div className="pt-1 border-t border-slate-50">
          <p className="text-xs text-slate-400 mb-1.5">Clientes este mes</p>
          <div className="flex flex-wrap gap-1">
            {w.workAssignments.map((a: any) => (
              <span key={a.id} className="text-xs bg-slate-50 text-slate-600 border border-slate-100 rounded-full px-2 py-0.5">
                {a.client?.displayName?.split(' ').slice(0, 2).join(' ') ?? '?'}
                {a.hours ? ` · ${formatNumber(a.hours, 1)}h` : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      <Link href={`/trabajadoras/${w.id}`} className="text-xs text-blue-600 hover:underline mt-auto">
        Ver ficha completa →
      </Link>
    </div>
  )
}

function Metric({ label, value, highlight, positive }: { label: string; value: string; highlight?: boolean; positive?: boolean }) {
  return (
    <div>
      <p className="text-xs text-slate-400 mb-0.5">{label}</p>
      <p className={`text-sm font-600 ${highlight ? 'text-blue-700' : positive != null ? (positive ? 'text-emerald-700' : 'text-red-600') : 'text-slate-800'}`}>
        {value}
      </p>
    </div>
  )
}
