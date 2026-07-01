'use client'

import { useState, useEffect, useCallback } from 'react'
import { Users, Plus, Search, ChevronRight, ArrowUpDown } from 'lucide-react'
import { formatCurrency, formatNumber, MONTH_NAMES, currentMonth, currentYear } from '@/lib/utils'
import Card from '@/components/ui/Card'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import Link from 'next/link'
import { habitualWorkerNames, hasAnyActiveDefault } from '@/lib/client-assignments'

type SortKey = 'name' | 'income' | 'hours'

export default function ClientesPage() {
  const [clients, setClients] = useState<any[]>([])
  const [month, setMonth] = useState(currentMonth())
  const [year, setYear] = useState(currentYear())
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('income')

  const isAnnual = month === 0

  const load = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/clientes?month=${month}&year=${year}`)
    setClients(await res.json())
    setLoading(false)
  }, [month, year])

  useEffect(() => { load() }, [load])

  async function createClient() {
    if (!newName.trim()) return
    setSaving(true)
    await fetch('/api/clientes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: newName.trim() }),
    })
    setNewName('')
    setShowNew(false)
    setSaving(false)
    load()
  }

  // Derivar métricas por cliente (sirven igual para mes o año: el array ya viene filtrado).
  const rows = clients.map(c => {
    const invoices = c.invoices ?? []
    const income = invoices.filter((i: any) => i.status === 'validated').reduce((s: number, i: any) => s + (i.baseAmount ?? 0), 0)
    const pendingCount = invoices.filter((i: any) => i.status === 'pending').length
    const hours = (c.workAssignments ?? []).reduce((s: number, a: any) => s + (a.hours ?? 0), 0)
    const assignmentWorkers = [...new Set((c.workAssignments ?? []).map((a: any) => a.worker?.name).filter(Boolean))] as string[]
    // Trabajadoras a mostrar: las de WorkAssignment, o las habituales si no hay ninguna ese periodo.
    const habitual = habitualWorkerNames(c.defaultAssignments ?? [])
    const workers = assignmentWorkers.length > 0 ? assignmentWorkers : habitual
    const hasDefault = hasAnyActiveDefault(c.defaultAssignments ?? [])
    return { client: c, income, pendingCount, hours, workers, hasDefault, fromHabitual: assignmentWorkers.length === 0 && habitual.length > 0 }
  })

  const filtered = rows
    .filter(r => r.client.displayName.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      if (sortKey === 'income') return b.income - a.income
      if (sortKey === 'hours') return b.hours - a.hours
      return a.client.displayName.localeCompare(b.client.displayName)
    })

  return (
    <div className="p-6 space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-xl font-700 text-slate-900">Clientes</h1>
            <p className="text-sm text-slate-500 mt-0.5">{clients.length} clientes activos</p>
          </div>
          {isAnnual && (
            <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-100 rounded-full px-3 py-1">
              Vista anual {year}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <select value={month} onChange={e => setMonth(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none">
            <option value={0}>Todo el año</option>
            {MONTH_NAMES.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
          </select>
          <select value={year} onChange={e => setYear(+e.target.value)} className="px-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none">
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <Button icon={Plus} variant="primary" onClick={() => setShowNew(true)}>Nuevo cliente</Button>
        </div>
      </div>

      {/* New client form */}
      {showNew && (
        <Card padding="md">
          <p className="text-sm font-semibold text-slate-700 mb-3">Añadir nuevo cliente</p>
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <label className="text-xs text-slate-500 block mb-1">Nombre del cliente *</label>
              <input
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Ej: CCPP CALLE MAYOR 10"
                value={newName}
                onChange={e => setNewName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && createClient()}
                autoFocus
              />
            </div>
            <Button variant="primary" onClick={createClient} loading={saving}>Crear cliente</Button>
            <Button onClick={() => setShowNew(false)}>Cancelar</Button>
          </div>
        </Card>
      )}

      {/* Search + sort */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            placeholder="Buscar cliente..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <select
          value={sortKey}
          onChange={e => setSortKey(e.target.value as SortKey)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-700 focus:outline-none"
          title="Ordenar por"
        >
          <option value="income">Ordenar: {isAnnual ? 'facturación año' : 'facturación'}</option>
          <option value="hours">Ordenar: {isAnnual ? 'horas año' : 'horas'}</option>
          <option value="name">Ordenar: nombre</option>
        </select>
      </div>

      {/* Table */}
      <Card padding="none">
        {loading ? (
          <p className="text-sm text-slate-400 text-center py-10">Cargando...</p>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Users} title="Sin clientes"
            description="Los clientes se crean automáticamente al importar facturas, o puedes añadirlos manualmente."
            action={<Button icon={Plus} variant="primary" onClick={() => setShowNew(true)}>Añadir cliente</Button>} />
        ) : (
          <table className="data-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th className="text-right">{isAnnual ? 'Facturación año' : 'Facturación mes'}</th>
                <th>{isAnnual ? 'Horas año' : 'Horas mes'}</th>
                <th>Trabajadoras</th>
                <th>{isAnnual ? 'Facturas año' : 'Facturas mes'}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ client: c, income, pendingCount, hours, workers, fromHabitual }) => (
                <tr key={c.id}>
                  <td>
                    <div>
                      <p className="font-medium text-slate-800">{c.displayName}</p>
                      {c.aliases?.length > 0 && (
                        <p className="text-xs text-slate-400 mt-0.5">También: {c.aliases.map((a: any) => a.alias).join(', ')}</p>
                      )}
                    </div>
                  </td>
                  <td className="text-right">
                    {income > 0
                      ? <span className="font-semibold text-slate-900">{formatCurrency(income)}</span>
                      : <span className="text-slate-300">—</span>}
                    {pendingCount > 0 && (
                      <span className="ml-2 text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full">{pendingCount} pendiente</span>
                    )}
                  </td>
                  <td className="text-slate-600">
                    {hours > 0 ? `${formatNumber(hours, 1)} h` : <span className="text-slate-300">—</span>}
                  </td>
                  <td>
                    {workers.length > 0
                      ? <div className="flex gap-1 flex-wrap items-center">
                          {workers.map((w: string) => (
                            <span key={w} className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{w}</span>
                          ))}
                          {fromHabitual && <span className="text-xs text-slate-400" title="Trabajadora habitual (sin asignación confirmada este periodo)">habitual</span>}
                        </div>
                      : <span className="text-slate-300 text-xs">Sin asignar</span>}
                  </td>
                  <td className="text-slate-500 text-sm">{(c.invoices ?? []).length}</td>
                  <td>
                    <Link href={`/clientes/${c.id}`} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors inline-flex">
                      <ChevronRight size={16} />
                    </Link>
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
