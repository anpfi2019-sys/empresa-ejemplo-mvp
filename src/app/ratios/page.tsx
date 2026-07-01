'use client'

import { useState, useEffect, useCallback } from 'react'
import { BarChart2, AlertCircle } from 'lucide-react'
import { formatCurrency, formatPercent, formatNumber, MONTH_NAMES, currentMonth, currentYear } from '@/lib/utils'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

export default function RatiosPage() {
  const [data, setData] = useState<any>(null)
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/ratios?month=${month}&year=${year}`)
    setData(await res.json())
    setLoading(false)
  }, [month, year])

  useEffect(() => { load() }, [load])

  const s = data?.summary

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Ratios</h1>
          <p className="text-sm text-slate-500 mt-0.5">Análisis de rentabilidad mensual</p>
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

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Ingresos sin IVA', value: formatCurrency(s?.incomeWithoutVat) },
          { label: 'Gastos totales', value: formatCurrency(s?.totalExpenses) },
          { label: 'Gasto de personal', value: formatCurrency(s?.payrollCost) },
          { label: 'Resultado estimado', value: formatCurrency(s?.estimatedResult) },
          { label: 'Margen bruto', value: formatCurrency(s?.grossMargin) },
          { label: 'Margen bruto %', value: s?.grossMarginPct != null ? formatPercent(s.grossMarginPct) : '—' },
          { label: 'Ingreso / hora', value: s?.avgIncomePerHour != null ? formatCurrency(s.avgIncomePerHour) : '—' },
          { label: 'Coste / hora', value: s?.avgCostPerHour != null ? formatCurrency(s.avgCostPerHour) : '—' },
        ].map(k => (
          <div key={k.label} className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{k.label}</p>
            <p className="text-xl font-700 text-slate-900 mt-1">{loading ? '...' : k.value}</p>
          </div>
        ))}
      </div>

      {/* Worker ratios */}
      <Card padding="none">
        <div className="p-5 border-b border-slate-100">
          <CardTitle>Ratios por trabajadora</CardTitle>
          <p className="text-xs text-slate-400 mt-0.5">Ingresos generados según horas asignadas por cliente</p>
        </div>
        {loading ? (
          <p className="text-sm text-slate-400 text-center py-8">Calculando...</p>
        ) : (data?.workerRatios?.length ?? 0) === 0 ? (
          <p className="text-sm text-slate-400 text-center py-8">Sin datos de horas o nóminas</p>
        ) : (
          <>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Trabajadora</th>
                  <th className="text-right">Horas</th>
                  <th className="text-right">Ingresos generados</th>
                  <th className="text-right">Coste empresa</th>
                  <th className="text-right">Ingreso − coste</th>
                  <th className="text-right">Ingreso/hora</th>
                  <th className="text-right">Coste/hora</th>
                  <th className="text-right">Margen %</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.workerRatios.map((w: any) => (
                  <tr key={w.workerId}>
                    <td className="font-medium text-slate-800">{w.name}</td>
                    <td className="text-right text-slate-600">{w.hours > 0 ? `${formatNumber(w.hours, 1)} h` : '—'}</td>
                    <td className="text-right font-semibold text-slate-900">{formatCurrency(w.income)}</td>
                    <td className="text-right text-slate-600">{formatCurrency(w.cost)}</td>
                    <td className={`text-right font-semibold ${w.margin > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {formatCurrency(w.margin)}
                    </td>
                    <td className="text-right text-slate-600">{w.incomePerHour != null ? formatCurrency(w.incomePerHour) : '—'}</td>
                    <td className="text-right text-slate-600">{w.costPerHour != null ? formatCurrency(w.costPerHour) : '—'}</td>
                    <td className={`text-right font-semibold ${(w.marginPct ?? 0) > 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                      {w.marginPct != null ? formatPercent(w.marginPct) : '—'}
                    </td>
                    <td>
                      {w.hasMissingData && (
                        <span title="Faltan datos" className="text-amber-500"><AlertCircle size={13} /></span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="p-4">
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={data.workerRatios} margin={{ left: 0, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={v => `${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={36} />
                  <Tooltip formatter={(v: any) => formatCurrency(v)} />
                  <Bar dataKey="income" name="Ingresos" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="cost" name="Coste" fill="#e2e8f0" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </>
        )}
      </Card>

      {/* Client ratios */}
      <Card padding="none">
        <div className="p-5 border-b border-slate-100">
          <CardTitle>Ratios por cliente</CardTitle>
          <p className="text-xs text-slate-400 mt-0.5">Facturación e ingreso por hora de cada cliente</p>
        </div>
        {loading ? (
          <p className="text-sm text-slate-400 text-center py-8">Calculando...</p>
        ) : (data?.clientRatios?.length ?? 0) === 0 ? (
          <p className="text-sm text-slate-400 text-center py-8">Sin facturas validadas</p>
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th className="text-right">Ingresos</th>
                <th className="text-right">Horas</th>
                <th>Trabajadoras</th>
                <th className="text-right">€/hora</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.clientRatios.map((c: any) => (
                <tr key={c.clientId}>
                  <td className="font-medium text-slate-800">{c.name}</td>
                  <td className="text-right font-semibold text-slate-900">{formatCurrency(c.income)}</td>
                  <td className="text-right text-slate-600">{c.hours > 0 ? `${formatNumber(c.hours, 1)} h` : '—'}</td>
                  <td>
                    <div className="flex gap-1 flex-wrap">
                      {c.workers.map((w: string) => (
                        <span key={w} className="text-xs text-slate-600 bg-slate-100 rounded-full px-2 py-0.5">{w}</span>
                      ))}
                    </div>
                  </td>
                  <td className="text-right font-semibold text-slate-900">
                    {c.incomePerHour != null ? formatCurrency(c.incomePerHour) : '—'}
                  </td>
                  <td>
                    {c.hasMissingHours && (
                      <span title="Sin horas" className="text-amber-500"><AlertCircle size={13} /></span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
