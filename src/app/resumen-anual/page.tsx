'use client'

import { useState, useEffect, useCallback } from 'react'
import { CalendarRange } from 'lucide-react'
import { formatCurrency, formatPercent, formatNumber, currentYear } from '@/lib/utils'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import EmptyState from '@/components/ui/EmptyState'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, LineChart, Line, Legend,
} from 'recharts'

export default function ResumenAnualPage() {
  const [year, setYear] = useState(currentYear())
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/resumen-anual?year=${year}`)
    setData(await res.json())
    setLoading(false)
  }, [year])

  useEffect(() => { load() }, [load])

  const s = data?.summary
  const hasData = data?.monthly?.some((m: any) => m.hasData)

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null
    return (
      <div className="bg-white border border-slate-100 shadow-card-hover rounded-xl p-3 text-xs">
        <p className="font-semibold text-slate-700 mb-2">{label}</p>
        {payload.map((p: any) => (
          <div key={p.name} className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full" style={{ background: p.color }} />
            <span className="text-slate-500">{p.name}:</span>
            <span className="font-semibold text-slate-800">{formatCurrency(p.value)}</span>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Resumen anual</h1>
          <p className="text-sm text-slate-500 mt-0.5">Visión global del ejercicio</p>
        </div>
        <select value={year} onChange={e => setYear(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
          {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>

      {/* Top KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Ingresos acumulados', value: formatCurrency(s?.totalIncome) },
          { label: 'Gastos acumulados', value: formatCurrency(s?.totalExpenses) },
          { label: 'Margen bruto acumulado', value: formatCurrency(s?.totalMargin) },
          { label: 'Resultado estimado', value: formatCurrency(s?.totalResult) },
          { label: 'Margen bruto %', value: s?.grossMarginPct != null ? formatPercent(s.grossMarginPct) : '—' },
          { label: 'Horas totales', value: s?.totalHours ? `${formatNumber(s.totalHours, 1)} h` : '—' },
          { label: 'Ingreso medio / hora', value: s?.avgIncomePerHour != null ? formatCurrency(s.avgIncomePerHour) : '—' },
          { label: 'Mejor mes (ingresos)', value: s?.bestIncomeMonth ?? '—' },
        ].map(k => (
          <div key={k.label} className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{k.label}</p>
            <p className="text-xl font-700 text-slate-900 mt-1">{loading ? '...' : k.value}</p>
          </div>
        ))}
      </div>

      {!hasData && !loading ? (
        <EmptyState icon={CalendarRange} title={`Sin datos para ${year}`}
          description="Importa el Excel de contabilidad y añade facturas para ver el resumen anual." />
      ) : (
        <>
          {/* Monthly income vs expenses */}
          <Card padding="md">
            <CardHeader>
              <CardTitle>Ingresos y gastos mensuales {year}</CardTitle>
            </CardHeader>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={data?.monthly ?? []} margin={{ left: 0, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" tickFormatter={(n: string) => n.slice(0, 3)} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={36} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 12 }} />
                <Bar dataKey="income" name="Ingresos" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="totalExpenses" name="Gastos" fill="#e2e8f0" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>

          {/* Margin trend */}
          <Card padding="md">
            <CardHeader>
              <CardTitle>Evolución del margen bruto</CardTitle>
            </CardHeader>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={data?.monthly ?? []} margin={{ left: 0, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" tickFormatter={(n: string) => n.slice(0, 3)} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={v => `${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={36} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="grossMargin" name="Margen bruto" stroke="#10b981" strokeWidth={2.5} dot={{ fill: '#10b981', r: 3 }} />
                <Line type="monotone" dataKey="estimatedResult" name="Resultado estimado" stroke="#8b5cf6" strokeWidth={2} strokeDasharray="4 2" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </Card>

          {/* Monthly breakdown table */}
          <Card padding="none">
            <div className="p-5 border-b border-slate-100">
              <CardTitle>Desglose mensual {year}</CardTitle>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Mes</th>
                  <th className="text-right">Ingresos</th>
                  <th className="text-right">Gastos</th>
                  <th className="text-right">Coste personal</th>
                  <th className="text-right">Margen bruto</th>
                  <th className="text-right">Resultado</th>
                  <th className="text-right">Horas</th>
                </tr>
              </thead>
              <tbody>
                {data?.monthly?.map((m: any) => (
                  <tr key={m.month} className={!m.hasData ? 'opacity-30' : ''}>
                    <td className="font-medium text-slate-700">{m.name}</td>
                    <td className="text-right font-semibold text-slate-900">{m.income > 0 ? formatCurrency(m.income) : '—'}</td>
                    <td className="text-right text-slate-600">{m.totalExpenses > 0 ? formatCurrency(m.totalExpenses) : '—'}</td>
                    <td className="text-right text-slate-600">{m.payrollCost > 0 ? formatCurrency(m.payrollCost) : '—'}</td>
                    <td className={`text-right font-semibold ${m.grossMargin > 0 ? 'text-emerald-700' : m.grossMargin < 0 ? 'text-red-600' : 'text-slate-400'}`}>
                      {m.hasData ? formatCurrency(m.grossMargin) : '—'}
                    </td>
                    <td className={`text-right font-semibold ${m.estimatedResult > 0 ? 'text-emerald-700' : m.estimatedResult < 0 ? 'text-red-600' : 'text-slate-400'}`}>
                      {m.hasData ? formatCurrency(m.estimatedResult) : '—'}
                    </td>
                    <td className="text-right text-slate-600">{m.hours > 0 ? `${formatNumber(m.hours, 1)} h` : '—'}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold">
                  <td className="text-slate-800">Total {year}</td>
                  <td className="text-right text-slate-900">{formatCurrency(s?.totalIncome)}</td>
                  <td className="text-right text-slate-900">{formatCurrency(s?.totalExpenses)}</td>
                  <td className="text-right text-slate-600">—</td>
                  <td className="text-right text-emerald-700">{formatCurrency(s?.totalMargin)}</td>
                  <td className={`text-right ${(s?.totalResult ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{formatCurrency(s?.totalResult)}</td>
                  <td className="text-right text-slate-600">{s?.totalHours ? `${formatNumber(s.totalHours, 1)} h` : '—'}</td>
                </tr>
              </tbody>
            </table>
          </Card>

          {/* Worker annual ranking */}
          {data?.workerRanking?.length > 0 && (
            <Card padding="none">
              <div className="p-5 border-b border-slate-100">
                <CardTitle>Ranking anual de trabajadoras</CardTitle>
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Trabajadora</th>
                    <th className="text-right">Ingresos generados</th>
                    <th className="text-right">Coste empresa</th>
                    <th className="text-right">Margen</th>
                    <th className="text-right">Horas totales</th>
                  </tr>
                </thead>
                <tbody>
                  {data.workerRanking.map((w: any, i: number) => (
                    <tr key={w.name}>
                      <td className="text-slate-400 font-700 text-sm">{i + 1}</td>
                      <td className="font-semibold text-slate-800">{w.name}</td>
                      <td className="text-right font-semibold text-slate-900">{formatCurrency(w.income)}</td>
                      <td className="text-right text-slate-600">{formatCurrency(w.cost)}</td>
                      <td className={`text-right font-semibold ${w.margin >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {formatCurrency(w.margin)}
                      </td>
                      <td className="text-right text-slate-600">{w.hours > 0 ? `${formatNumber(w.hours, 1)} h` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
