'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  CheckCircle2, AlertCircle, XCircle, Clock, HelpCircle,
  RefreshCw, ChevronDown, ChevronRight, ArrowRight, Zap,
} from 'lucide-react'
import { formatCurrency, currentYear } from '@/lib/utils'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import Link from 'next/link'

// ── Types ─────────────────────────────────────────────────────────
type MonthStatus = 'complete' | 'nearly_complete' | 'pending_review' | 'inconsistent' | 'uncalculable' | 'no_data' | 'mes_en_curso'
type Confidence  = 'confirmed' | 'pending' | 'error' | 'no_data' | 'en_curso' | 'bank_confirmed'

const STATUS_CONFIG: Record<MonthStatus, { label: string; cls: string; dot: string }> = {
  complete:       { label: 'Completo',              cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  nearly_complete:{ label: 'Casi completo',         cls: 'bg-blue-50 text-blue-700 border-blue-200',          dot: 'bg-blue-500' },
  pending_review: { label: 'Pendiente de revisión', cls: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-500' },
  inconsistent:   { label: 'Inconsistente',         cls: 'bg-red-50 text-red-700 border-red-200',             dot: 'bg-red-500' },
  uncalculable:   { label: 'Sin datos críticos',    cls: 'bg-slate-100 text-slate-600 border-slate-200',      dot: 'bg-slate-400' },
  no_data:        { label: 'Sin datos',             cls: 'bg-slate-50 text-slate-400 border-slate-100',       dot: 'bg-slate-200' },
  mes_en_curso:   { label: 'Mes en curso',          cls: 'bg-violet-50 text-violet-700 border-violet-200',    dot: 'bg-violet-400' },
}

const CONF_CONFIG: Record<Confidence, { icon: React.ReactNode; cls: string }> = {
  confirmed:       { icon: <CheckCircle2 size={13} />, cls: 'text-emerald-600' },
  pending:         { icon: <Clock size={13} />,        cls: 'text-amber-500' },
  error:           { icon: <XCircle size={13} />,      cls: 'text-red-500' },
  no_data:         { icon: <HelpCircle size={13} />,   cls: 'text-slate-300' },
  en_curso:        { icon: <Clock size={13} />,        cls: 'text-violet-400' },
  bank_confirmed:  { icon: <CheckCircle2 size={13} />, cls: 'text-blue-500' },
}

const ISSUE_CLS: Record<string, string> = {
  error:   'bg-red-50 border-red-100 text-red-700',
  warning: 'bg-amber-50 border-amber-100 text-amber-700',
  info:    'bg-slate-50 border-slate-100 text-slate-600',
}

function ConfBadge({ conf }: { conf: Confidence }) {
  const c = CONF_CONFIG[conf]
  return <span className={`inline-flex items-center gap-1 ${c.cls}`}>{c.icon}</span>
}

// Build a context-carrying link from a cuadratura issue to its destination page.
// Carries month/year + a semantic issue key + fromReview so the target page
// selects the right month and shows the contextual banner — never the current month.
function issueHref(action: string, month: number, year: number): string {
  const map: Record<string, { base: string; issue: string }> = {
    go_facturas: { base: '/facturas', issue: 'invoice_pending' },
    go_gastos:   { base: '/gastos',   issue: 'vat_unknown' },
    go_nominas:  { base: '/nominas',  issue: 'missing_payroll' },
    go_horas:    { base: '/horas',    issue: 'missing_hours' },
  }
  const m = map[action]
  if (!m) return action === 'go_revision' ? '/revision' : '/configuracion'
  const sp = new URLSearchParams({ month: String(month), year: String(year), issue: m.issue, fromReview: 'true' })
  return `${m.base}?${sp.toString()}`
}

function StatusBadge({ status }: { status: MonthStatus }) {
  const s = STATUS_CONFIG[status]
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${s.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  )
}

// ── Month card ────────────────────────────────────────────────────
function MonthCard({ data, year, onRefresh }: { data: any; year: number; onRefresh: () => void }) {
  const [open, setOpen] = useState(data.status !== 'complete' && data.status !== 'no_data' && data.status !== 'mes_en_curso')
  const [executing, setExecuting] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  async function runAction(action: any) {
    if (!action.api) return
    setExecuting(action.id)
    setMsg(null)
    const res = await fetch(action.api.url, {
      method: action.api.method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(action.api.body),
    })
    const result = await res.json()
    setExecuting(null)
    if (result.updated !== undefined) {
      setMsg(`✓ ${result.updated} registros actualizados`)
      onRefresh()
    } else {
      setMsg(result.error ?? 'Error desconocido')
    }
  }

  const errors  = (data.issues ?? []).filter((i: any) => i.level === 'error')
  const warns   = (data.issues ?? []).filter((i: any) => i.level === 'warning')
  const infos   = (data.issues ?? []).filter((i: any) => i.level === 'info')

  return (
    <Card padding="none" className="overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center gap-4 px-5 py-4 hover:bg-slate-50 transition-colors text-left"
      >
        <div className="flex-1 flex items-center gap-3">
          <h3 className="text-base font-700 text-slate-900">{data.monthName} {year}</h3>
          <StatusBadge status={data.status} />
          {errors.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-red-600">
              <XCircle size={12} /> {errors.length} error{errors.length > 1 ? 'es' : ''}
            </span>
          )}
          {warns.length > 0 && (
            <span className="flex items-center gap-1 text-xs text-amber-600">
              <AlertCircle size={12} /> {warns.length} pendiente{warns.length > 1 ? 's' : ''}
            </span>
          )}
        </div>
        {/* Quick stats */}
        <div className="hidden lg:flex items-center gap-6 text-xs text-slate-500">
          <span>
            <ConfBadge conf={data.income.confidence} /> {formatCurrency(data.income.validated)} ingresos
          </span>
          <span>
            <ConfBadge conf={data.nominas.confidence} /> {formatCurrency(data.nominas.costTotal)} coste
          </span>
          <span>
            <ConfBadge conf={data.horas.confidence} /> {data.horas.total.toFixed(0)} h
          </span>
        </div>
        {open ? <ChevronDown size={16} className="text-slate-400 shrink-0" /> : <ChevronRight size={16} className="text-slate-400 shrink-0" />}
      </button>

      {/* Detail */}
      {open && (
        <div className="border-t border-slate-100">
          {/* Data grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-100">
            <DataCell
              label="Facturas / Ingresos"
              conf={data.income.confidence}
              main={`${data.income.countValidated} validadas · ${formatCurrency(data.income.validated)}`}
              sub={data.income.countClear > 0
                ? `+ ${data.income.countClear} legibles (${formatCurrency(data.income.pendingClear)})`
                : data.income.countPending > 0
                  ? `${data.income.countPending} pendientes`
                  : undefined}
              subCls={data.income.countClear > 0 ? 'text-amber-600' : 'text-slate-400'}
            />
            <DataCell
              label="IVA repercutido"
              conf={data.income.confidence}
              main={formatCurrency(data.iva.repercutido)}
              sub={`Soportado: ${formatCurrency(data.iva.soportado)}`}
            />
            <DataCell
              label="Coste personal (Excel)"
              conf={data.expenses.imported ? 'confirmed' : 'no_data'}
              main={data.expenses.imported ? formatCurrency(data.expenses.personnel) : '—'}
              sub={data.expenses.imported ? `Operativos: ${formatCurrency(data.expenses.operational)}` : 'Sin Excel importado'}
              subCls={!data.expenses.imported ? 'text-amber-500' : 'text-slate-400'}
            />
            <DataCell
              label="Coste empresa (nóminas)"
              conf={data.nominas.confidence}
              main={data.nominas.costTotal > 0 ? formatCurrency(data.nominas.costTotal) : '—'}
              sub={data.nominas.costTotal === 0 && data.nominas.count > 0
                ? 'Pendiente — sin listado de costes válido'
                : data.nominas.costDiffVsExcel > 50 && data.nominas.costTotal > 0
                  ? `Diferencia vs Excel: ${formatCurrency(data.nominas.costDiffVsExcel)}`
                  : `${data.nominas.count} nóminas`}
              subCls={data.nominas.costTotal === 0 && data.nominas.count > 0
                ? 'text-red-500'
                : data.nominas.costDiffVsExcel > 50
                  ? 'text-amber-500'
                  : 'text-slate-400'}
            />
            <DataCell
              label="Horas trabajadas"
              conf={data.horas.confidence}
              main={`${data.horas.total.toFixed(0)} h`}
              sub={data.horas.missingWorkers.length > 0
                ? `Sin horas: ${data.horas.missingWorkers.join(', ')}`
                : data.horas.assignmentHours > 0
                  ? `Por cliente: ${data.horas.assignmentHours} h · dif. ${data.horas.assignmentDiff} h (no es error)`
                  : `${data.horas.workerCount} trabajadoras con horas`}
              subCls={data.horas.missingWorkers.length > 0 ? 'text-amber-500' : 'text-slate-400'}
            />
            <DataCell
              label="IVA gastos"
              conf={data.expenses.unknownVatCount > 0 ? 'pending' : data.expenses.imported ? 'confirmed' : 'no_data'}
              main={data.expenses.imported ? formatCurrency(data.expenses.vatDeductible) + ' deducible' : '—'}
              sub={data.expenses.unknownVatCount > 0
                ? `${data.expenses.unknownVatCount} conceptos sin clasificar`
                : data.expenses.imported ? 'IVA clasificado' : 'Sin gastos'}
              subCls={data.expenses.unknownVatCount > 0 ? 'text-amber-500' : 'text-slate-400'}
            />
            <DataCell
              label="Pagos fiscales"
              conf={data.expenses.imported ? 'confirmed' : 'no_data'}
              main={data.expenses.imported ? formatCurrency(data.expenses.taxes) : '—'}
              sub={data.expenses.taxes > 0 ? 'Mod. 303 / 111' : data.expenses.imported ? 'Sin pagos este mes' : 'Sin Excel'}
            />
            <DataCell
              label="IVA a liquidar (est.)"
              conf={data.iva.repercutido > 0 ? (data.iva.soportado > 0 ? 'confirmed' : 'pending') : 'no_data'}
              main={data.iva.repercutido > 0 ? formatCurrency(data.iva.liquidar) : '—'}
              sub="Orientativo · confirmar con gestoría"
              subCls={data.iva.liquidar < 0 ? 'text-emerald-600' : 'text-slate-400'}
            />
            <DataCell
              label="Banco — cobrado"
              conf={data.banco?.confidence ?? 'no_data'}
              main={data.banco?.hasData ? formatCurrency(data.banco.income) : '—'}
              sub={data.banco?.hasData
                ? `${data.banco.transactions} movimientos`
                : 'Sin extracto importado'}
              subCls={!data.banco?.hasData ? 'text-slate-300' : 'text-slate-400'}
            />
            <DataCell
              label="Banco — pagado"
              conf={data.banco?.confidence ?? 'no_data'}
              main={data.banco?.hasData ? formatCurrency(data.banco.expense) : '—'}
              sub={data.banco?.unknown > 0
                ? `${data.banco.unknown} sin clasificar`
                : data.banco?.hasData ? 'Todo clasificado' : undefined}
              subCls={data.banco?.unknown > 0 ? 'text-amber-500' : 'text-slate-400'}
            />
          </div>

          {/* Mes en curso notice */}
          {data.isMesEnCurso && (
            <div className="mx-5 my-4 flex items-start gap-2 text-xs text-violet-700 bg-violet-50 rounded-lg border border-violet-100 px-3 py-2.5">
              <Clock size={13} className="shrink-0 mt-0.5 text-violet-400" />
              <span>Mes en curso — los datos son parciales. No se generan alertas de datos faltantes.</span>
            </div>
          )}

          {/* Issues */}
          {(errors.length > 0 || warns.length > 0 || infos.length > 0) && (
            <div className="px-5 py-4 space-y-2">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Pendientes</p>
              {[...errors, ...warns, ...infos].map((issue: any, i: number) => (
                <div key={i} className={`flex items-start gap-3 text-xs rounded-lg border px-3 py-2.5 ${ISSUE_CLS[issue.level]}`}>
                  <span className="shrink-0 mt-0.5">
                    {issue.level === 'error' ? <XCircle size={13} />
                      : issue.level === 'warning' ? <AlertCircle size={13} />
                      : <AlertCircle size={13} className="text-slate-400" />}
                  </span>
                  <span className="flex-1 leading-relaxed">{issue.msg}</span>
                  {issue.actionLabel && issue.action?.startsWith('go_') && (
                    <Link href={issueHref(issue.action, data.month, year)}
                      className="shrink-0 font-semibold text-current hover:underline flex items-center gap-1 whitespace-nowrap">
                      {issue.actionLabel} <ArrowRight size={11} />
                    </Link>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Quick actions */}
          {(data.actions?.length > 0 || msg) && (
            <div className="px-5 pb-4 flex items-center gap-3 flex-wrap">
              {data.actions?.map((action: any) => (
                action.api ? (
                  <Button
                    key={action.id}
                    icon={Zap}
                    size="sm"
                    variant="primary"
                    loading={executing === action.id}
                    onClick={() => runAction(action)}
                  >
                    {action.label}
                  </Button>
                ) : (
                  <Link key={action.id} href={action.href ?? '/'}>
                    <Button size="sm" icon={ArrowRight}>{action.label}</Button>
                  </Link>
                )
              ))}
              {msg && (
                <span className={`text-xs ${msg.startsWith('✓') ? 'text-emerald-600' : 'text-red-600'}`}>
                  {msg}
                </span>
              )}
            </div>
          )}

          {/* Note on estimated metrics */}
          {(data.nominas.confidence === 'error' || data.horas.confidence === 'error') && (
            <div className="mx-5 mb-4 flex items-start gap-2 text-xs text-slate-500 bg-slate-50 rounded-lg border border-slate-100 px-3 py-2">
              <HelpCircle size={13} className="shrink-0 mt-0.5 text-slate-400" />
              <span>
                Con datos incompletos, los ratios por trabajadora (ingreso/h, coste/h, margen) de este mes
                <strong> no son calculables</strong> de forma fiable.
              </span>
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function DataCell({ label, conf, main, sub, subCls }: {
  label: string; conf: Confidence; main: string; sub?: string; subCls?: string
}) {
  return (
    <div className="bg-white px-4 py-3">
      <div className="flex items-center gap-1.5 mb-1">
        <ConfBadge conf={conf} />
        <p className="text-xs text-slate-400">{label}</p>
      </div>
      <p className="text-sm font-semibold text-slate-800">{main}</p>
      {sub && <p className={`text-xs mt-0.5 ${subCls ?? 'text-slate-400'}`}>{sub}</p>}
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────
export default function CuadraturaPage() {
  const [year, setYear] = useState(currentYear())
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/cuadratura?year=${year}`)
    setData(await res.json())
    setLoading(false)
  }, [year])

  useEffect(() => { load() }, [load])

  const summary = data?.summary
  const months: any[] = data?.months ?? []

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-700 text-slate-900">Cuadratura de datos</h1>
          <p className="text-sm text-slate-500 mt-0.5">Auditoría de calidad por mes — qué está confirmado, pendiente o incompleto</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={year} onChange={e => setYear(+e.target.value)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <Button icon={RefreshCw} size="sm" loading={loading} onClick={load}>Actualizar</Button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex items-center gap-4 flex-wrap">
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Leyenda:</p>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <CheckCircle2 size={13} className="text-emerald-600" /> Confirmado
        </span>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <Clock size={13} className="text-amber-500" /> Pendiente
        </span>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <XCircle size={13} className="text-red-500" /> Error / Inconsistente
        </span>
        <span className="flex items-center gap-1.5 text-xs text-slate-500">
          <HelpCircle size={13} className="text-slate-300" /> Sin datos
        </span>
      </div>

      {/* Annual summary */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <SummaryCard
            label="Ingresos validados"
            value={formatCurrency(summary.totalIncome)}
            sub={summary.totalDetected > summary.totalIncome
              ? `+ ${formatCurrency(summary.totalDetected - summary.totalIncome)} pendientes legibles`
              : undefined}
            color="text-blue-700"
          />
          <SummaryCard
            label="Coste empresa (nóminas)"
            value={formatCurrency(summary.totalCostPayrolls)}
            sub={summary.totalCostExcel > 0
              ? `Excel personal: ${formatCurrency(summary.totalCostExcel)}`
              : 'Sin Excel importado'}
            color="text-violet-700"
          />
          <SummaryCard label="Horas totales" value={`${summary.totalHours.toFixed(0)} h`} color="text-slate-700" />
          {summary.totalBankIncome > 0 && (
            <SummaryCard
              label="Banco cobrado (acum.)"
              value={formatCurrency(summary.totalBankIncome)}
              sub={summary.totalBankExpense > 0 ? `Pagado: ${formatCurrency(summary.totalBankExpense)}` : undefined}
              color="text-blue-700"
            />
          )}
          <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Estado meses</p>
            <div className="space-y-1">
              {[
                { key: 'complete', label: 'Completos', cnt: summary.complete, cls: 'text-emerald-700' },
                { key: 'nearly', label: 'Casi completos', cnt: summary.nearlyComplete, cls: 'text-blue-600' },
                { key: 'pending', label: 'Pendientes', cnt: summary.pendingReview, cls: 'text-amber-600' },
                { key: 'error', label: 'Con errores', cnt: summary.inconsistentOrError, cls: 'text-red-600' },
              ].map(({ key, label, cnt, cls }) => (
                <div key={key} className="flex justify-between text-xs">
                  <span className="text-slate-500">{label}</span>
                  <span className={`font-semibold ${cls}`}>{cnt}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* IVA summary */}
      {summary && summary.totalVatRepercutido > 0 && (
        <Card padding="md">
          <div className="grid grid-cols-3 gap-6">
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">IVA repercutido (acum.)</p>
              <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(summary.totalVatRepercutido)}</p>
              <p className="text-xs text-slate-400 mt-0.5">Cobrado a clientes</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">IVA soportado (acum.)</p>
              <p className="text-xl font-700 text-slate-900 mt-1">{formatCurrency(summary.totalVatSoportado)}</p>
              <p className="text-xs text-slate-400 mt-0.5">Deducible en gastos</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Balance IVA (est.)</p>
              <p className={`text-xl font-700 mt-1 ${(summary.totalVatRepercutido - summary.totalVatSoportado) > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                {formatCurrency(summary.totalVatRepercutido - summary.totalVatSoportado)}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">Estimación orientativa · confirmar con gestoría</p>
            </div>
          </div>
        </Card>
      )}

      {/* Month cards */}
      {loading ? (
        <p className="text-sm text-slate-400 text-center py-10">Analizando datos...</p>
      ) : months.length === 0 ? (
        <Card padding="lg">
          <p className="text-sm text-slate-400 text-center py-6">Sin datos para {year}</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {months.map(m => (
            <MonthCard key={m.month} data={m} year={year} onRefresh={load} />
          ))}
        </div>
      )}

      {/* Note */}
      <Card padding="md">
        <p className="text-xs text-slate-500 leading-relaxed">
          <strong className="text-slate-700">Nota sobre coste de personal:</strong> El coste del Excel es el flujo de caja real (nóminas + SS + anticipos). El coste por nóminas es el coste empresa oficial por trabajadora. Si hay diferencia, puede ser normal (anticipos, pagos agrupados, diferencias de timing). Los ratios por trabajadora siempre usan el coste por nóminas, nunca el Excel.
        </p>
      </Card>
    </div>
  )
}

function SummaryCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-card p-4">
      <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</p>
      <p className={`text-xl font-700 mt-1 ${color ?? 'text-slate-900'}`}>{value}</p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  )
}
