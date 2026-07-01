'use client'

import { useState } from 'react'
import { X, Check, Clock, AlertCircle, ExternalLink } from 'lucide-react'
import Link from 'next/link'
import Button from './Button'
import { MONTH_NAMES } from '@/lib/utils'

export type ResolverType =
  | 'missing_payroll'
  | 'payroll_pending'
  | 'missing_hours'
  | 'client_no_hours'
  | 'vat_unknown'
  | 'bank_unmatched'
  | 'invoice_pending'
  | 'generic'

export interface ResolverContext {
  reviewItemId?: string
  workerId?: string
  payrollId?: string
  expenseId?: string
  invoiceId?: string
  transactionId?: string
  clientId?: string
  month?: number
  year?: number
}

interface ResolverModalProps {
  open: boolean
  onClose: () => void
  onResolved: () => void
  type: ResolverType
  title: string
  description?: string
  context: ResolverContext
  advancedHref?: string
}

const OPTION_SETS: Record<ResolverType, Array<{ value: string; label: string }>> = {
  missing_payroll: [
    { value: 'upload',         label: 'Subir nómina PDF (pantalla avanzada)' },
    { value: 'use_usual',      label: 'Usar coste habitual confirmado' },
    { value: 'manual_cost',    label: 'Introducir coste empresa manual' },
    { value: 'not_available',  label: 'Marcar como no disponible' },
    { value: 'pending',        label: 'Dejar pendiente' },
  ],
  payroll_pending: [
    { value: 'validate',       label: 'Validar nómina (coste correcto)' },
    { value: 'manual_cost',    label: 'Corregir coste empresa manual' },
    { value: 'use_usual',      label: 'Usar coste habitual confirmado' },
    { value: 'not_available',  label: 'Marcar como no disponible' },
    { value: 'pending',        label: 'Dejar pendiente' },
  ],
  missing_hours: [
    { value: 'upload',         label: 'Subir archivo de horas (pantalla avanzada)' },
    { value: 'use_usual',      label: 'Usar horas habituales' },
    { value: 'use_prev_month', label: 'Usar horas del mes anterior' },
    { value: 'manual_hours',   label: 'Introducir horas manualmente' },
    { value: 'not_applicable', label: 'Marcar como no aplicable (0 h)' },
    { value: 'pending',        label: 'Dejar pendiente' },
  ],
  client_no_hours: [
    { value: 'copy_jan',       label: 'Copiar horas de enero' },
    { value: 'copy_prev',      label: 'Copiar horas del mes anterior' },
    { value: 'manual_hours',   label: 'Introducir horas manualmente' },
    { value: 'assign_worker',  label: 'Asignar trabajadora (pantalla avanzada)' },
    { value: 'pending',        label: 'Dejar pendiente' },
  ],
  vat_unknown: [
    { value: 'no_vat',         label: 'Sin IVA (exento)' },
    { value: 'vat_21',         label: 'IVA 21% incluido' },
    { value: 'vat_10',         label: 'IVA 10% incluido' },
    { value: 'tax_payment',    label: 'Pago fiscal (Mod. 303/111)' },
    { value: 'manual_vat',     label: 'Introducir tipo de IVA manualmente' },
    { value: 'pending',        label: 'Dejar pendiente' },
  ],
  bank_unmatched: [
    { value: 'match_invoice',         label: 'Asociar a factura' },
    { value: 'match_expense',         label: 'Asociar a gasto' },
    { value: 'match_payroll_manual',  label: 'Asociar como pago de nómina / pago trabajadora' },
    { value: 'match_payroll',         label: 'Conciliar con nómina (automático)' },
    { value: 'match_tax',             label: 'Asociar a impuesto' },
    { value: 'internal',              label: 'Transferencia interna' },
    { value: 'ignore',                label: 'Ignorar' },
    { value: 'pending',               label: 'Dejar pendiente' },
  ],
  invoice_pending: [
    { value: 'validate',       label: 'Validar factura' },
    { value: 'ignore',         label: 'Ignorar factura' },
    { value: 'pending',        label: 'Dejar pendiente' },
  ],
  generic: [
    { value: 'resolved',       label: 'Marcar como resuelto' },
    { value: 'dismissed',      label: 'Ignorar (indicar motivo)' },
    { value: 'pending',        label: 'Dejar pendiente' },
  ],
}

const TYPE_TITLE: Record<ResolverType, string> = {
  missing_payroll:  'Falta nómina',
  payroll_pending:  'Nómina pendiente',
  missing_hours:    'Faltan horas',
  client_no_hours:  'Cliente sin horas',
  vat_unknown:      'Gasto con IVA desconocido',
  bank_unmatched:   'Movimiento bancario sin conciliar',
  invoice_pending:  'Factura pendiente',
  generic:          'Resolver elemento',
}

const MANUAL_INPUT = new Set(['manual_cost', 'manual_hours', 'manual_vat'])
const REQUIRES_REASON = new Set(['dismissed'])

export default function ResolverModal({
  open, onClose, onResolved, type, title, description, context, advancedHref,
}: ResolverModalProps) {
  const [selected, setSelected] = useState<string>('')
  const [manualValue, setManualValue] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stillMissing, setStillMissing] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  // Payroll manual subform
  const [payrollWorkerName, setPayrollWorkerName] = useState('')
  const [payrollMonthVal, setPayrollMonthVal] = useState(context.month ?? 1)
  const [payrollYearVal, setPayrollYearVal] = useState(context.year ?? new Date().getFullYear())
  const [paymentType, setPaymentType] = useState('payroll_normal')

  const options = OPTION_SETS[type] ?? OPTION_SETS.generic
  const needsManualInput = MANUAL_INPUT.has(selected)
  const needsReason = REQUIRES_REASON.has(selected)
  const isPayrollManual = selected === 'match_payroll_manual'

  if (!open) return null

  function reset() {
    setSelected(''); setManualValue(''); setNotes('')
    setError(null); setStillMissing(null); setSuccess(false)
    setPayrollWorkerName(''); setPaymentType('payroll_normal')
  }

  async function handleResolve() {
    if (!selected) return
    if (needsManualInput && !manualValue) return
    if (needsReason && !notes) { setError('Indica un motivo para ignorar'); return }
    if (isPayrollManual && !payrollWorkerName.trim()) {
      setError('Indica el nombre de la trabajadora'); return
    }
    setSaving(true)
    setError(null)
    setStillMissing(null)
    try {
      const payload: any = { action: selected, type, context, notes }
      if (needsManualInput) payload.value = manualValue
      if (isPayrollManual) {
        payload.payrollWorkerName = payrollWorkerName.trim()
        payload.payrollMonthVal = payrollMonthVal
        payload.payrollYearVal = payrollYearVal
        payload.paymentType = paymentType
      }

      const res = await fetch('/api/revision/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        setError(data.error ?? `Error ${res.status}`)
        return
      }

      if (data.resolved) {
        setSuccess(true)
        setTimeout(() => { reset(); onResolved(); onClose() }, 800)
      } else {
        // Not resolved — keep modal open and surface what is still missing.
        setStillMissing(data.stillMissing ?? data.message ?? 'No se ha podido resolver.')
        // 'pending' is a deliberate no-op: close quietly after showing the note.
        if (selected === 'pending') {
          setTimeout(() => { reset(); onResolved(); onClose() }, 700)
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-md animate-fade-in">
        {/* Header */}
        <div className="flex items-start justify-between px-6 pt-5 pb-4 border-b border-slate-100">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-0.5">
              {TYPE_TITLE[type]}
              {context.month ? ` · ${context.month}/${context.year}` : ''}
            </p>
            <h2 className="text-base font-700 text-slate-900 leading-snug">{title}</h2>
            {description && (
              <p className="text-sm text-slate-500 mt-1 leading-relaxed">{description}</p>
            )}
          </div>
          <button onClick={onClose} className="ml-4 shrink-0 p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition-colors">
            <X size={16} />
          </button>
        </div>

        {/* Options */}
        <div className="px-6 py-4 space-y-2 max-h-[40vh] overflow-y-auto">
          {options.map(opt => (
            <button
              key={opt.value}
              onClick={() => { setSelected(opt.value); setStillMissing(null); setError(null) }}
              className={`w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition-colors ${
                selected === opt.value
                  ? 'border-blue-500 bg-blue-50 text-blue-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Payroll manual subform */}
        {isPayrollManual && (
          <div className="px-6 pb-3 space-y-3">
            <div className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 text-xs text-blue-700">
              Usa esta opción cuando el movimiento bancario corresponde al pago de una nómina, adelanto, descuento o regularización de una trabajadora. <span className="font-semibold">No cambia el coste empresa;</span> solo clasifica el pago bancario.
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Trabajadora</label>
              <input
                type="text" autoFocus
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Ej: Laura Martín"
                value={payrollWorkerName}
                onChange={e => setPayrollWorkerName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Mes de la nómina</label>
                <select
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={payrollMonthVal}
                  onChange={e => setPayrollMonthVal(parseInt(e.target.value))}
                >
                  {MONTH_NAMES.map((n, i) => <option key={i + 1} value={i + 1}>{n}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Año</label>
                <input
                  type="number"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={payrollYearVal}
                  onChange={e => setPayrollYearVal(parseInt(e.target.value))}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Tipo de movimiento</label>
              <select
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={paymentType}
                onChange={e => setPaymentType(e.target.value)}
              >
                <option value="payroll_normal">Nómina normal</option>
                <option value="payroll_advance">Adelanto de nómina</option>
                <option value="payroll_with_advance">Nómina con adelanto incluido</option>
                <option value="payroll_discount_adjustment">Nómina con descuento / regularización</option>
                <option value="payroll_complementary">Pago complementario</option>
              </select>
            </div>
          </div>
        )}

        {/* Manual input */}
        {needsManualInput && (
          <div className="px-6 pb-2">
            <input
              type="number" step="0.01" autoFocus
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={selected === 'manual_hours' ? 'Horas (ej: 86.25)' : selected === 'manual_vat' ? 'Tipo IVA % (ej: 21)' : 'Coste empresa en € (ej: 1075.15)'}
              value={manualValue}
              onChange={e => setManualValue(e.target.value)}
            />
          </div>
        )}

        {/* Notes / reason */}
        {selected && selected !== 'pending' && (
          <div className="px-6 pb-2">
            <input
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={needsReason ? 'Motivo (obligatorio)' : 'Observaciones (opcional)'}
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </div>
        )}

        {error && (
          <div className="mx-6 mb-2 flex items-center gap-2 bg-red-50 border border-red-100 rounded-lg px-3 py-2 text-xs text-red-700">
            <AlertCircle size={13} /> {error}
          </div>
        )}
        {stillMissing && !success && (
          <div className="mx-6 mb-2 flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 text-xs text-amber-800">
            <AlertCircle size={13} className="mt-0.5 shrink-0" /> {stillMissing}
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center gap-2 px-6 py-4 border-t border-slate-100">
          {advancedHref && (
            <Link href={advancedHref} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">
              <ExternalLink size={12} /> Abrir pantalla avanzada
            </Link>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" onClick={onClose}>Cancelar</Button>
            <Button
              size="sm" variant="primary"
              icon={success ? Check : saving ? Clock : undefined}
              loading={saving}
              disabled={!selected || (needsManualInput && !manualValue) || (isPayrollManual && !payrollWorkerName.trim())}
              onClick={handleResolve}
            >
              {success ? 'Resuelto' : 'Confirmar'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
