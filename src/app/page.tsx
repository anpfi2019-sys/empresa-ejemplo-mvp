'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  Euro, TrendingUp, TrendingDown, Users, Clock,
  AlertCircle, FileText, Upload, RefreshCw, BarChart2,
  ArrowUpRight, CheckCircle2, Receipt, Landmark, ShieldCheck,
} from 'lucide-react'
import { MONTH_NAMES, formatCurrency, formatPercent, formatNumber, currentMonth, currentYear } from '@/lib/utils'
import StatCard from '@/components/ui/StatCard'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'
import Link from 'next/link'

interface BancoData {
  income: number; expense: number; transfers: number; net: number; unknown: number
  balanceEnd?: number | null; balanceDate?: string | null
  hasBankData: boolean; diffIncome: number; diffExpense: number
}

interface DashboardData {
  period: { month: number; year: number }
  income: { withoutVat: number; withoutVatPending: number; vat: number; withVat: number; clearPending?: number; clearPendingAmount?: number; detected?: number }
  expenses: { personnel: number; fixed: number; variable: number; taxes: number; operational: number; total: number }
  payrolls: { total: number; count?: number; costMissing?: boolean }
  margins: { gross: number; grossPct: number | null; operational: number; estimatedResult: number }
  hours: { total: number; avgIncome: number | null; avgCost: number | null }
  iva?: { repercutido: number; soportado: number; liquidar: number; unknownExpenses: number }
  banco?: BancoData
  pending: { invoices: number; invoicesError: number; invoicesWithoutDate: number; payrolls: number; reviewItems: number; clientsWithoutHours: number; expensesUnknownVat: number; bankUnknown: number; bankNeedsReview: number }
  charts: {
    yearData: Array<{ month: number; income: number; expenses: number; personnel: number; operational: number; taxes: number; margin: number }>
    categoryBreakdown: Array<{ name: string; value: number; fill: string }>
    workerRanking: Array<{ name: string; income: number; cost: number; margin: number; marginPct: number; hours: number }>
    clientRanking: Array<{ clientId: string; name: string; income: number }>
  }
}

function MonthPicker({ month, year, onChange }: { month: number; year: number; onChange: (m: number, y: number) => void }) {
  const years = [year - 1, year, year + 1]
  return (
    <div className="flex items-center gap-2">
      <select value={month} onChange={e => onChange(parseInt(e.target.value), year)}
        className="px-3 py-1.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
        {MONTH_NAMES.map((name, i) => <option key={i + 1} value={i + 1}>{name}</option>)}
      </select>
      <select value={year} onChange={e => onChange(month, parseInt(e.target.value))}
        className="px-3 py-1.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>
    </div>
  )
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white border border-slate-100 shadow-card-hover rounded-xl p-3 text-xs">
      <p className="font-semibold text-slate-700 mb-2">{MONTH_NAMES[(label ?? 1) - 1]}</p>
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

export default function Dashboard() {
  const [mode, setMode] = useState<'monthly' | 'annual'>('monthly')
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const url = mode === 'annual'
        ? `/api/dashboard?year=${year}&mode=annual`
        : `/api/dashboard?month=${month}&year=${year}`
      const res = await fetch(url)
      setData(await res.json())
    } finally {
      setLoading(false)
    }
  }, [mode, month, year])

  useEffect(() => { load() }, [load])

  const totalPending = data
    ? data.pending.invoices + data.pending.invoicesError + data.pending.payrolls
      + data.pending.reviewItems + data.pending.expensesUnknownVat
      + data.pending.bankUnknown + data.pending.bankNeedsReview
    : 0

  return (
    <div className="space-y-6 p-4 animate-fade-in md:p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Panel principal</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {mode === 'annual' ? `Resumen acumulado ${year}` : 'Vista financiera mensual de Ejemplo MVP Servicios'}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:justify-end">
          {/* Mode toggle */}
          <div className="flex items-center bg-slate-100 rounded-lg p-0.5 gap-0.5">
            <button
              onClick={() => setMode('monthly')}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${mode === 'monthly' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Mes
            </button>
            <button
              onClick={() => setMode('annual')}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${mode === 'annual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              Año
            </button>
          </div>
          {mode === 'monthly'
            ? <MonthPicker month={month} year={year} onChange={(m, y) => { setMonth(m); setYear(y) }} />
            : (
              <select value={year} onChange={e => setYear(parseInt(e.target.value))}
                className="px-3 py-1.5 text-sm font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
                {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
              </select>
            )
          }
          <Button icon={RefreshCw} size="sm" onClick={load} loading={loading}>Actualizar</Button>
        </div>
      </div>

      {/* Pending alerts */}
      {totalPending > 0 && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <AlertCircle size={16} className="text-amber-500 shrink-0 mt-0.5" />
          <div className="flex-1 text-sm text-amber-800">
            <p className="font-semibold mb-0.5">Elementos pendientes de revisión</p>
            <ul className="text-xs space-y-0.5 text-amber-700">
              {data!.pending.invoicesError > 0 && <li>· {data!.pending.invoicesError} facturas con error de lectura</li>}
              {data!.pending.invoicesWithoutDate > 0 && <li>· {data!.pending.invoicesWithoutDate} facturas sin fecha asignada</li>}
              {data!.pending.invoices > 0 && <li>· {data!.pending.invoices} facturas pendientes de validar</li>}
              {data!.pending.payrolls > 0 && <li>· {data!.pending.payrolls} nóminas pendientes</li>}
              {data!.pending.expensesUnknownVat > 0 && <li>· {data!.pending.expensesUnknownVat} gastos con IVA sin clasificar</li>}
              {data!.pending.bankUnknown > 0 && <li>· {data!.pending.bankUnknown} movimiento{data!.pending.bankUnknown !== 1 ? 's' : ''} bancario{data!.pending.bankUnknown !== 1 ? 's' : ''} sin clasificar</li>}
              {data!.pending.bankNeedsReview > 0 && <li>· {data!.pending.bankNeedsReview} movimiento{data!.pending.bankNeedsReview !== 1 ? 's' : ''} bancario{data!.pending.bankNeedsReview !== 1 ? 's' : ''} por revisar</li>}
              {data!.pending.reviewItems > 0 && <li>· {data!.pending.reviewItems} elementos en revisión</li>}
            </ul>
          </div>
          <Link href="/revision" className="shrink-0 text-xs font-semibold text-amber-700 hover:underline">
            Revisar →
          </Link>
        </div>
      )}

      {/* Fila 1 — Visión rápida */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total facturado con IVA"
          value={loading ? '...' : formatCurrency(data?.income.withVat)}
          sub="Total facturado a clientes"
          icon={FileText}
          iconColor="text-blue-500"
        />
        <StatCard
          label="Ingresos sin IVA"
          value={loading ? '...' : formatCurrency(data?.income.withoutVat)}
          sub="Base imponible / ingresos reales sin IVA"
          icon={Euro}
          iconColor="text-blue-400"
        />
        <StatCard
          label="Cobrado en banco"
          value={loading ? '...' : formatCurrency(data?.banco?.income)}
          sub={data?.banco?.hasBankData ? 'Entradas reales detectadas' : 'Sin extracto importado'}
          icon={Landmark}
          iconColor={data?.banco?.hasBankData ? 'text-emerald-500' : 'text-slate-300'}
        />
        <StatCard
          label="Resultado operativo"
          value={loading ? '...' : formatCurrency(data?.margins.operational)}
          sub="Ingresos sin IVA − coste empresa − gastos operativos"
          icon={BarChart2}
          iconColor={data?.margins.operational != null && data.margins.operational >= 0 ? 'text-emerald-500' : 'text-red-500'}
        />
      </div>

      {/* Fila 2 — Costes y salidas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Coste empresa nóminas"
          value={loading ? '...' : data?.payrolls.costMissing ? 'Pendiente' : formatCurrency(data?.payrolls.total)}
          sub={data?.payrolls.costMissing ? 'Sin listado de costes válido' : 'SS + salario bruto / coste empresa'}
          icon={Users}
          iconColor={data?.payrolls.costMissing ? 'text-amber-500' : 'text-violet-500'}
          pending={data?.payrolls.costMissing}
        />
        <StatCard
          label="Gastos operativos"
          value={loading ? '...' : formatCurrency(data?.expenses.operational)}
          sub="Fijos + Variables"
          icon={TrendingDown}
          iconColor="text-orange-400"
        />
        <StatCard
          label="Pagos fiscales"
          value={loading ? '...' : formatCurrency(data?.expenses.taxes)}
          sub="Modelo 303, 111…"
          icon={Landmark}
          iconColor="text-red-500"
        />
        <StatCard
          label="Resultado neto estimado"
          value={loading ? '...' : formatCurrency(data?.margins.estimatedResult)}
          sub="Ingresos − gastos operativos − personal − impuestos"
          icon={Receipt}
          iconColor={data?.margins.estimatedResult != null && data.margins.estimatedResult >= 0 ? 'text-emerald-500' : 'text-red-500'}
        />
      </div>

      {/* Fila 3 — Control y productividad */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label={mode === 'annual' ? 'Horas anuales' : 'Horas del mes'}
          value={loading ? '...' : `${formatNumber(data?.hours.total, 1)} h`}
          icon={Clock}
          iconColor="text-sky-500"
        />
        <StatCard
          label="Ingreso / hora"
          value={loading ? '...' : formatCurrency(data?.hours.avgIncome)}
          sub="Excluye personal administrativo"
          icon={Euro}
          iconColor="text-teal-500"
        />
        <StatCard
          label="Pendientes reales"
          value={loading ? '...' : String(totalPending)}
          sub={totalPending === 0 ? 'Todo al día' : 'Requieren atención'}
          icon={totalPending === 0 ? CheckCircle2 : AlertCircle}
          iconColor={totalPending === 0 ? 'text-emerald-500' : 'text-amber-500'}
          pending={totalPending > 0}
        />
        <StatCard
          label="Margen bruto"
          value={loading ? '...' : formatCurrency(data?.margins.gross)}
          sub={data?.margins.grossPct != null ? `${formatPercent(data.margins.grossPct)} · Después de coste empresa` : 'Después de coste empresa'}
          icon={TrendingUp}
          iconColor="text-emerald-500"
        />
      </div>

      {/* IVA balance */}
      {data?.iva && (data.iva.repercutido > 0 || data.iva.soportado > 0) && (
        <Card padding="md">
          <div className="flex items-center justify-between mb-4">
            <CardTitle>Balance IVA</CardTitle>
            {data.iva.unknownExpenses > 0 && (
              <span className="text-xs text-amber-600 bg-amber-50 border border-amber-100 rounded-full px-2.5 py-0.5">
                {data.iva.unknownExpenses} gastos sin clasificar
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">IVA repercutido</p>
              <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(data.iva.repercutido)}</p>
              <p className="text-xs text-slate-400 mt-0.5">Cobrado a clientes</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">IVA soportado</p>
              <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(data.iva.soportado)}</p>
              <p className="text-xs text-slate-400 mt-0.5">Deducible en gastos</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">A liquidar (Mod. 303)</p>
              <p className={`text-xl font-700 mt-1 ${data.iva.liquidar > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                {formatCurrency(data.iva.liquidar)}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Repercutido − soportado</p>
            </div>
          </div>
        </Card>
      )}

      {/* Banco layer */}
      {data?.banco?.hasBankData && (
        <Card padding="md">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Landmark size={15} className="text-slate-500" />
              <CardTitle>Capa Banco</CardTitle>
            </div>
            <Link href="/banco" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
              Ver movimientos <ArrowUpRight size={11} />
            </Link>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-4">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Cobrado en banco</p>
              <p className="text-xl font-700 text-emerald-700 mt-1">{formatCurrency(data.banco.income)}</p>
              <p className="text-xs text-slate-400 mt-0.5">Ingresos detectados</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Pagado por banco</p>
              <p className="text-xl font-700 text-red-600 mt-1">{formatCurrency(data.banco.expense)}</p>
              <p className="text-xs text-slate-400 mt-0.5">Salidas detectadas</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Flujo neto bancario</p>
              <p className={`text-xl font-700 mt-1 ${data.banco.net >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                {formatCurrency(data.banco.net)}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Cobrado − pagado</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Movimientos sin clasificar</p>
              <p className={`text-xl font-700 mt-1 ${data.banco.unknown > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
                {data.banco.unknown}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Revisar en Banco</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Saldo final extracto</p>
              <p className="text-xl font-700 text-slate-900 mt-1">
                {data.banco.balanceEnd != null ? formatCurrency(data.banco.balanceEnd) : '—'}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {data.banco.balanceDate ? new Date(data.banco.balanceDate).toLocaleDateString('es-ES') : 'Sin saldo'}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100">
            <div className="flex items-start justify-between gap-4 text-sm">
              <div>
                <p className="text-slate-600 font-medium">Diferencia facturación-cobro</p>
                <p className="text-xs text-slate-400 mt-0.5">Facturado con IVA menos cobrado en banco</p>
              </div>
              <span className={`font-semibold shrink-0 ${Math.abs(data.banco.diffIncome) < 100 ? 'text-emerald-600' : 'text-amber-600'}`}>
                {data.banco.diffIncome > 0 ? '+' : ''}{formatCurrency(data.banco.diffIncome)}
              </span>
            </div>
            <div className="flex items-start justify-between gap-4 text-sm">
              <div>
                <p className="text-slate-600 font-medium">Diferencia gastos app-banco</p>
                <p className="text-xs text-slate-400 mt-0.5">Salidas calculadas por la app menos pagos detectados en banco</p>
              </div>
              <span className={`font-semibold shrink-0 ${Math.abs(data.banco.diffExpense) < 100 ? 'text-emerald-600' : 'text-amber-600'}`}>
                {data.banco.diffExpense > 0 ? '+' : ''}{formatCurrency(data.banco.diffExpense)}
              </span>
            </div>
          </div>
          {data.banco.transfers > 0 && (
            <p className="text-xs text-slate-500 mt-3 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
              <span className="font-medium">Traspasos entre cuentas propias:</span> {formatCurrency(data.banco.transfers)} — no son ingresos ni gastos.
            </p>
          )}
          {data.banco.unknown > 0 && (
            <p className="text-xs text-amber-600 mt-2 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
              <span className="font-medium">Movimientos bancarios sin clasificar:</span> {data.banco.unknown} — revisar en <Link href="/banco" className="underline">Banco</Link>.
            </p>
          )}
        </Card>
      )}
      {!data?.banco?.hasBankData && !loading && (
        <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
          <Landmark size={15} className="text-slate-400" />
          <p className="text-sm text-slate-500">
            Sin datos bancarios para este período. <Link href="/banco" className="text-blue-600 hover:underline">Importa el extracto bancario →</Link>
          </p>
        </div>
      )}

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card padding="md" className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{mode === 'annual' ? `Ingresos y salidas — ${year}` : `Evolución anual ${year}`}</CardTitle>
          </CardHeader>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={data?.charts.yearData ?? []} margin={{ left: 0, right: 0 }}>
              <defs>
                <linearGradient id="gIncome" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                  <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="gExpenses" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.12} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis dataKey="month" tickFormatter={m => MONTH_NAMES[m - 1]?.slice(0, 3)} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} width={36} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="income" name="Ingresos" stroke="#3b82f6" strokeWidth={2} fill="url(#gIncome)" dot={false} />
              <Area type="monotone" dataKey="expenses" name="Salidas" stroke="#ef4444" strokeWidth={2} fill="url(#gExpenses)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </Card>

        <Card padding="md">
          <CardHeader>
            <CardTitle>Desglose de salidas</CardTitle>
          </CardHeader>
          {data?.charts.categoryBreakdown?.length ? (
            <>
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={data.charts.categoryBreakdown} cx="50%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={3} dataKey="value">
                    {data.charts.categoryBreakdown.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                  </Pie>
                  <Tooltip formatter={(v: any) => formatCurrency(v)} />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-2 mt-3">
                {data.charts.categoryBreakdown.map((c, i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.fill }} />
                      <span className="text-slate-600">{c.name}</span>
                    </div>
                    <span className="font-semibold text-slate-800">{formatCurrency(c.value)}</span>
                  </div>
                ))}
                {data.expenses.total > 0 && (
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                    <span className="font-semibold text-slate-700">Total salidas</span>
                    <span className="font-700 text-slate-900">{formatCurrency(data.expenses.total)}</span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-400 text-center py-8">Sin datos de gastos</p>
          )}
        </Card>
      </div>

      {/* Worker & client rankings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card padding="none">
          <div className="p-5 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <CardTitle>{mode === 'annual' ? `Trabajadoras — acumulado ${year}` : 'Trabajadoras — ingresos generados'}</CardTitle>
              <Link href="/trabajadoras" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                Ver fichas <ArrowUpRight size={11} />
              </Link>
            </div>
          </div>
          {data?.charts.workerRanking?.length ? (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={data.charts.workerRanking} layout="vertical" margin={{ left: 8, right: 16 }}>
                <XAxis type="number" tickFormatter={v => `${(v / 1000).toFixed(1)}k`} tick={{ fontSize: 10, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} width={52} />
                <Tooltip formatter={(v: any) => formatCurrency(v)} />
                <Bar dataKey="income" name="Ingresos" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                <Bar dataKey="cost" name="Coste" fill="#e2e8f0" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-xs text-slate-400 text-center py-8">Sin datos de horas o nóminas</p>
          )}
        </Card>

        <Card padding="none">
          <div className="p-5 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <CardTitle>{mode === 'annual' ? `Clientes — facturación ${year}` : 'Clientes — facturación del mes'}</CardTitle>
              <Link href="/clientes" className="text-xs text-blue-600 hover:underline flex items-center gap-1">
                Ver todos <ArrowUpRight size={11} />
              </Link>
            </div>
          </div>
          {data?.charts.clientRanking?.length ? (
            <div className="divide-y divide-slate-50">
              {data.charts.clientRanking.slice(0, 6).map((c, i) => (
                <div key={i} className="flex items-center gap-3 px-5 py-3">
                  <span className="text-xs font-700 text-slate-300 w-4">{i + 1}</span>
                  <p className="text-sm text-slate-700 flex-1 truncate" title={c.name}>{c.name}</p>
                  <span className="text-sm font-600 text-slate-900 shrink-0">{formatCurrency(c.income)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-400 text-center py-8">Sin facturas validadas este mes</p>
          )}
        </Card>
      </div>

      {/* Quick actions */}
      <Card padding="md">
        <CardTitle className="mb-4">Acciones rápidas</CardTitle>
        <div className="flex flex-wrap gap-3">
          <Link href="/facturas"><Button icon={FileText} variant="secondary">Gestionar facturas</Button></Link>
          <Link href="/gastos"><Button icon={Upload} variant="secondary">Importar Excel de gastos</Button></Link>
          <Link href="/horas"><Button icon={Clock} variant="secondary">Registrar horas</Button></Link>
          <Link href="/nominas"><Button icon={Users} variant="secondary">Subir nóminas</Button></Link>
          <Link href="/revision">
            <Button icon={AlertCircle} variant={totalPending > 0 ? 'primary' : 'secondary'}>
              Revisión pendientes{totalPending > 0 ? ` (${totalPending})` : ''}
            </Button>
          </Link>
          <Link href="/cuadratura"><Button icon={ShieldCheck} variant="secondary">Cuadratura de datos</Button></Link>
          <Link href="/resumen-anual"><Button icon={BarChart2} variant="secondary">Resumen anual</Button></Link>
        </div>
      </Card>
    </div>
  )
}
