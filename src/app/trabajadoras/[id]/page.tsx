'use client'

import { useState, useEffect } from 'react'
import { ArrowLeft, AlertCircle, Clock, TrendingUp, TrendingDown } from 'lucide-react'
import { formatCurrency, formatPercent, formatNumber, MONTH_NAMES } from '@/lib/utils'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts'

export default function TrabajadoraDetallePage() {
  const params = useParams<{ id: string }>()
  const [worker, setWorker] = useState<any>(null)
  const [year, setYear] = useState(new Date().getFullYear())
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/trabajadoras?id=${params.id}&year=${year}`)
      .then(r => r.json())
      .then(data => { setWorker(data); setLoading(false) })
  }, [params.id, year])

  if (loading || !worker) return <div className="p-6 text-sm text-slate-400">Cargando...</div>
  if (worker.error) return <div className="p-6 text-sm text-red-500">Trabajadora no encontrada</div>

  const monthly = (worker.monthly ?? []).filter((m: any) => m.hasData)
  const totals = worker.totals ?? {}
  const isAdmin = worker.workerType === 'admin_direction'

  const chartData = (worker.monthly ?? []).filter((m: any) => m.hasData).map((m: any) => ({
    month: MONTH_NAMES[m.month - 1].slice(0, 3),
    Ingresos: m.income,
    Coste: m.cost,
    Margen: m.margin,
    Horas: m.hours,
  }))

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/trabajadoras" className="p-2 rounded-lg hover:bg-slate-100 text-slate-500 transition-colors">
            <ArrowLeft size={16} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-700 text-slate-900">{worker.name}</h1>
              {isAdmin && (
                <span className="text-xs bg-violet-50 text-violet-700 border border-violet-100 rounded-full px-2 py-0.5 font-medium">
                  Administración
                </span>
              )}
              <span className={`w-2 h-2 rounded-full ${worker.status === 'active' ? 'bg-emerald-500' : 'bg-slate-300'}`} />
            </div>
            <p className="text-sm text-slate-500 mt-0.5">Ficha anual · {year}</p>
          </div>
        </div>
        <select value={year} onChange={e => setYear(+e.target.value)}
          className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
          {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatBox label="Ingresos generados" value={formatCurrency(totals.income)} accent />
        <StatBox label="Coste empresa (anual)" value={formatCurrency(totals.cost)} />
        <StatBox
          label="Margen bruto"
          value={formatCurrency(totals.margin)}
          sub={totals.marginPct != null ? formatPercent(totals.marginPct / 100) : undefined}
          positive={totals.margin > 0}
        />
        <StatBox label="Horas totales" value={`${formatNumber(totals.hours, 1)} h`} />
      </div>

      {/* Per-hour */}
      {!isAdmin && (totals.avgIncomePerHour || totals.avgCostPerHour) && (
        <div className="flex gap-4">
          {totals.avgIncomePerHour && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <TrendingUp size={14} className="text-emerald-500" />
              <span>{formatCurrency(totals.avgIncomePerHour)}/h ingreso medio</span>
            </div>
          )}
          {totals.avgCostPerHour && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <TrendingDown size={14} className="text-slate-400" />
              <span>{formatCurrency(totals.avgCostPerHour)}/h coste medio</span>
            </div>
          )}
        </div>
      )}

      {isAdmin && (
        <div className="flex items-center gap-2 text-xs text-violet-700 bg-violet-50 border border-violet-100 rounded-xl px-4 py-3">
          <AlertCircle size={13} className="text-violet-500 shrink-0" />
          Esta trabajadora tiene salario fijo y no entra en el cálculo de ratios por horas.
        </div>
      )}

      {/* Monthly chart */}
      {chartData.length > 0 && !isAdmin && (
        <Card padding="md">
          <CardHeader>
            <CardTitle>Evolución mensual {year}</CardTitle>
          </CardHeader>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData} margin={{ left: 0, right: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={36} />
              <Tooltip formatter={(v: any) => formatCurrency(v)} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Bar dataKey="Ingresos" fill="#3b82f6" radius={[3, 3, 0, 0]} />
              <Bar dataKey="Coste" fill="#e2e8f0" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Monthly table */}
      {monthly.length > 0 ? (
        <Card padding="none">
          <div className="p-5 border-b border-slate-100">
            <CardTitle>Detalle mensual</CardTitle>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Mes</th>
                <th className="text-right">Horas</th>
                {!isAdmin && <th className="text-right">Ingresos</th>}
                <th className="text-right">Coste empresa</th>
                {!isAdmin && <th className="text-right">Margen</th>}
                {!isAdmin && <th className="text-right">%</th>}
                <th className="text-right">Devengado</th>
              </tr>
            </thead>
            <tbody>
              {(worker.monthly ?? []).map((m: any) => {
                if (!m.hasData) return null
                return (
                  <tr key={m.month}>
                    <td className="font-medium text-slate-700">{MONTH_NAMES[m.month - 1]}</td>
                    <td className="text-right text-slate-600">
                      <span className="flex items-center justify-end gap-1">
                        <Clock size={11} className="text-slate-300" />
                        {m.hours > 0 ? `${formatNumber(m.hours, 1)} h` : '—'}
                      </span>
                    </td>
                    {!isAdmin && <td className="text-right font-semibold text-slate-900">{m.income > 0 ? formatCurrency(m.income) : '—'}</td>}
                    <td className="text-right text-slate-700">{m.cost > 0 ? formatCurrency(m.cost) : '—'}</td>
                    {!isAdmin && (
                      <td className={`text-right font-semibold ${m.margin > 0 ? 'text-emerald-700' : m.margin < 0 ? 'text-red-600' : 'text-slate-400'}`}>
                        {m.income > 0 || m.cost > 0 ? formatCurrency(m.margin) : '—'}
                      </td>
                    )}
                    {!isAdmin && (
                      <td className={`text-right text-xs ${m.marginPct != null && m.marginPct > 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                        {m.marginPct != null ? `${m.marginPct.toFixed(1)}%` : '—'}
                      </td>
                    )}
                    <td className="text-right text-slate-500 text-xs">
                      {m.totalDevengado ? formatCurrency(m.totalDevengado) : '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card padding="md">
          <p className="text-sm text-slate-400 text-center py-6">Sin datos registrados para {year}</p>
        </Card>
      )}
    </div>
  )
}

function StatBox({ label, value, sub, accent, positive }: {
  label: string; value: string; sub?: string; accent?: boolean; positive?: boolean
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</p>
      <p className={`text-xl font-700 mt-1 ${accent ? 'text-blue-700' : positive === true ? 'text-emerald-700' : positive === false ? 'text-red-600' : 'text-slate-900'}`}>
        {value}
      </p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  )
}
