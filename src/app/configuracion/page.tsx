'use client'

import { useState, useEffect } from 'react'
import { Settings, Database, Save, AlertTriangle, CheckCircle2, Download, Users, Receipt } from 'lucide-react'
import Card, { CardHeader, CardTitle } from '@/components/ui/Card'
import Button from '@/components/ui/Button'

const TREATMENT_LABELS: Record<string, string> = {
  includes_vat: 'Incluye IVA',
  no_vat: 'Sin IVA',
  tax_payment: 'Pago fiscal',
  unknown: 'Sin clasificar',
  manual: 'Manual',
}

export default function ConfiguracionPage() {
  const [settings, setSettings] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetConfirm, setResetConfirm] = useState('')
  const [resetting, setResetting] = useState(false)
  const [resetMsg, setResetMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  // Workers
  const [workers, setWorkers] = useState<any[]>([])
  const [workerEdits, setWorkerEdits] = useState<Record<string, any>>({})
  const [savingWorker, setSavingWorker] = useState<string | null>(null)
  const [savedWorker, setSavedWorker] = useState<string | null>(null)

  // VAT rules
  const [vatRules, setVatRules] = useState<any[]>([])
  const [vatEdits, setVatEdits] = useState<Record<string, any>>({})
  const [savingVat, setSavingVat] = useState<string | null>(null)
  const [savedVat, setSavedVat] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/configuracion').then(r => r.json()).then(d => {
      setSettings(d)
      setLoading(false)
    })
    fetch('/api/trabajadoras').then(r => r.json()).then((ws: any[]) => {
      setWorkers(ws)
      const edits: Record<string, any> = {}
      ws.forEach(w => { edits[w.id] = { ...w } })
      setWorkerEdits(edits)
    })
    fetch('/api/configuracion/vat-rules').then(r => r.json()).then((rules: any[]) => {
      setVatRules(rules)
      const edits: Record<string, any> = {}
      rules.forEach(r => { edits[r.id] = { ...r } })
      setVatEdits(edits)
    })
  }, [])

  async function saveSettings() {
    setSaving(true)
    await fetch('/api/configuracion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
    })
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  async function resetDatabase() {
    if (resetConfirm !== 'CONFIRMAR') return
    setResetting(true)
    const res = await fetch('/api/configuracion?action=reset', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: 'CONFIRMAR' }),
    })
    const result = await res.json()
    setResetting(false)
    setResetConfirm('')
    if (result.ok) {
      setResetMsg({ type: 'ok', text: 'Base de datos reseteada correctamente.' })
    } else {
      setResetMsg({ type: 'err', text: result.error ?? 'Error al resetear.' })
    }
  }

  async function saveWorker(id: string) {
    setSavingWorker(id)
    await fetch('/api/trabajadoras', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...workerEdits[id] }),
    })
    setSavingWorker(null)
    setSavedWorker(id)
    setTimeout(() => setSavedWorker(null), 2000)
  }

  function patchWorker(id: string, field: string, value: any) {
    setWorkerEdits(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }))
  }

  async function saveVatRule(id: string) {
    setSavingVat(id)
    await fetch('/api/configuracion/vat-rules', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...vatEdits[id] }),
    })
    setSavingVat(null)
    setSavedVat(id)
    setTimeout(() => setSavedVat(null), 2000)
  }

  function patchVat(id: string, field: string, value: any) {
    setVatEdits(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }))
  }

  async function exportData(type: string) {
    const res = await fetch(`/api/export?type=${type}`)
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ejemplo_mvp_${type}_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading) return <div className="p-6 text-sm text-slate-400">Cargando configuración...</div>

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-700 text-slate-900">Configuración</h1>
        <p className="text-sm text-slate-500 mt-0.5">Ajustes generales de la aplicación</p>
      </div>

      {/* Company settings */}
      <Card padding="md">
        <CardHeader>
          <CardTitle>Empresa</CardTitle>
          <Settings size={16} className="text-slate-400" />
        </CardHeader>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-slate-500 block mb-1">Nombre de la empresa</label>
            <input
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={settings.company_name ?? ''}
              onChange={e => setSettings({ ...settings, company_name: e.target.value })}
            />
          </div>
          <div>
            <label className="text-xs text-slate-500 block mb-1">IVA por defecto (%)</label>
            <input
              type="number"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              value={settings.vat_rate ?? '21'}
              onChange={e => setSettings({ ...settings, vat_rate: e.target.value })}
            />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <Button icon={Save} variant="primary" onClick={saveSettings} loading={saving}>
            Guardar cambios
          </Button>
          {saved && (
            <div className="flex items-center gap-1.5 text-sm text-emerald-700">
              <CheckCircle2 size={15} />
              Guardado
            </div>
          )}
        </div>
      </Card>

      {/* Workers */}
      <Card padding="none">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users size={16} className="text-slate-400" />
            <CardTitle>Trabajadoras</CardTitle>
          </div>
          <p className="text-xs text-slate-400">Horas/semana por defecto, tipo y ratios</p>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Tipo</th>
              <th className="text-center">Horas/semana</th>
              <th className="text-center">En ratios</th>
              <th className="text-center">Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {workers.map(w => {
              const e = workerEdits[w.id] ?? w
              return (
                <tr key={w.id}>
                  <td className="font-medium text-slate-800">{w.name}</td>
                  <td>
                    <select value={e.workerType ?? 'operative'} onChange={ev => patchWorker(w.id, 'workerType', ev.target.value)}
                      className="text-xs border border-slate-200 rounded-md px-2 py-1 focus:outline-none">
                      <option value="operative">Operativa</option>
                      <option value="admin_direction">Administración</option>
                      <option value="mixed">Mixta</option>
                    </select>
                  </td>
                  <td className="text-center">
                    <input type="number" min={0} max={60} step={1}
                      value={e.weeklyHoursDefault ?? ''}
                      onChange={ev => patchWorker(w.id, 'weeklyHoursDefault', ev.target.value ? +ev.target.value : null)}
                      className="w-16 text-center text-xs border border-slate-200 rounded-md px-2 py-1 focus:outline-none"
                      placeholder="—" />
                  </td>
                  <td className="text-center">
                    <input type="checkbox" checked={e.includeInHoursRatios ?? true}
                      onChange={ev => patchWorker(w.id, 'includeInHoursRatios', ev.target.checked)}
                      className="rounded" />
                  </td>
                  <td className="text-center">
                    <select value={e.status ?? 'active'} onChange={ev => patchWorker(w.id, 'status', ev.target.value)}
                      className="text-xs border border-slate-200 rounded-md px-2 py-1 focus:outline-none">
                      <option value="active">Activa</option>
                      <option value="inactive">Inactiva</option>
                    </select>
                  </td>
                  <td className="text-right pr-4">
                    {savedWorker === w.id ? (
                      <span className="text-xs text-emerald-600 flex items-center gap-1 justify-end">
                        <CheckCircle2 size={12} /> Guardado
                      </span>
                    ) : (
                      <Button size="sm" icon={Save} loading={savingWorker === w.id} onClick={() => saveWorker(w.id)}>
                        Guardar
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>

      {/* VAT Rules */}
      <Card padding="none">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Receipt size={16} className="text-slate-400" />
            <CardTitle>Reglas de IVA</CardTitle>
          </div>
          <p className="text-xs text-slate-400">Tratamiento IVA por concepto de gasto</p>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>Concepto</th>
              <th>Tratamiento</th>
              <th className="text-center">Tipo (%)</th>
              <th className="text-center">Deducible</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {vatRules.map(r => {
              const e = vatEdits[r.id] ?? r
              return (
                <tr key={r.id}>
                  <td className="font-medium text-slate-700 text-xs font-mono">{r.concept}</td>
                  <td>
                    <select value={e.vatTreatment ?? 'unknown'} onChange={ev => patchVat(r.id, 'vatTreatment', ev.target.value)}
                      className="text-xs border border-slate-200 rounded-md px-2 py-1 focus:outline-none">
                      {Object.entries(TREATMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td className="text-center">
                    <input type="number" min={0} max={100} step={1}
                      value={e.vatRate ?? 0}
                      onChange={ev => patchVat(r.id, 'vatRate', +ev.target.value)}
                      className="w-16 text-center text-xs border border-slate-200 rounded-md px-2 py-1 focus:outline-none" />
                  </td>
                  <td className="text-center">
                    <input type="checkbox" checked={e.vatDeductible ?? false}
                      onChange={ev => patchVat(r.id, 'vatDeductible', ev.target.checked)}
                      className="rounded" />
                  </td>
                  <td className="text-right pr-4">
                    {savedVat === r.id ? (
                      <span className="text-xs text-emerald-600 flex items-center gap-1 justify-end">
                        <CheckCircle2 size={12} /> Guardado
                      </span>
                    ) : (
                      <Button size="sm" icon={Save} loading={savingVat === r.id} onClick={() => saveVatRule(r.id)}>
                        Guardar
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>

      {/* Export */}
      <Card padding="md">
        <CardHeader>
          <CardTitle>Exportar datos</CardTitle>
          <Download size={16} className="text-slate-400" />
        </CardHeader>
        <p className="text-xs text-slate-500 mb-4">Descarga los datos en formato CSV para usar en Excel u otros programas.</p>
        <div className="flex flex-wrap gap-3">
          {[
            { key: 'facturas', label: 'Facturas' },
            { key: 'clientes', label: 'Clientes' },
            { key: 'gastos', label: 'Gastos' },
            { key: 'nominas', label: 'Nóminas' },
            { key: 'trabajadoras', label: 'Trabajadoras' },
            { key: 'resumen', label: 'Resumen mensual' },
          ].map(({ key, label }) => (
            <Button key={key} icon={Download} size="sm" onClick={() => exportData(key)}>
              {label}
            </Button>
          ))}
        </div>
      </Card>

      {/* Reset */}
      <Card padding="md">
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="text-red-500" />
            <CardTitle>Resetear base de datos</CardTitle>
          </div>
          <Database size={16} className="text-slate-400" />
        </CardHeader>
        <p className="text-sm text-slate-600 mb-1">
          Elimina <strong>todos los datos</strong> importados: facturas, gastos, nóminas, clientes, horas y asignaciones.
        </p>
        <p className="text-xs text-slate-400 mb-4">
          La configuración y las trabajadoras se conservan. Esta acción no se puede deshacer.
        </p>
        <div className="flex gap-3 items-end">
          <div>
            <label className="text-xs text-slate-500 block mb-1">Escribe CONFIRMAR para continuar</label>
            <input
              className="px-3 py-2 text-sm border border-red-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400 w-44"
              placeholder="CONFIRMAR"
              value={resetConfirm}
              onChange={e => setResetConfirm(e.target.value)}
            />
          </div>
          <Button
            variant="danger"
            onClick={resetDatabase}
            loading={resetting}
            disabled={resetConfirm !== 'CONFIRMAR'}
          >
            Resetear todo
          </Button>
        </div>
        {resetMsg && (
          <div className={`mt-3 px-3 py-2 rounded-lg text-sm ${resetMsg.type === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
            {resetMsg.text}
          </div>
        )}
      </Card>

      {/* Document processing note */}
      <Card padding="md">
        <CardHeader>
          <CardTitle>Procesamiento documental</CardTitle>
        </CardHeader>
        <p className="text-sm text-slate-600 mb-2">
          La aplicación conserva la <strong>lectura local</strong> de facturas y extractos en PDF.
        </p>
        <p className="text-xs text-slate-500 leading-relaxed">
          Esta copia contiene únicamente registros sintéticos. Los archivos que se suban durante una prueba local se guardan en la carpeta <code className="bg-slate-100 px-1 rounded">uploads</code> del proyecto.
        </p>
      </Card>
    </div>
  )
}
