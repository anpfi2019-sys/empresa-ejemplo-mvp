'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  LayoutDashboard, FileText, Users, Clock, UserCheck,
  Receipt, TrendingDown, BarChart2, CalendarRange,
  AlertCircle, Settings, Sparkles, ShieldCheck, Landmark, Menu, X,
} from 'lucide-react'

const NAV = [
  { href: '/',                label: 'Dashboard',       icon: LayoutDashboard },
  { href: '/facturas',        label: 'Facturas',         icon: FileText },
  { href: '/clientes',        label: 'Clientes',         icon: Users },
  { href: '/horas',           label: 'Horas',            icon: Clock },
  { href: '/trabajadoras',    label: 'Trabajadoras',     icon: UserCheck },
  { href: '/nominas',         label: 'Nóminas',          icon: Receipt },
  { href: '/gastos',          label: 'Gastos',           icon: TrendingDown },
  { href: '/banco',           label: 'Banco',            icon: Landmark },
  { href: '/ratios',          label: 'Ratios',           icon: BarChart2 },
  { href: '/resumen-anual',   label: 'Resumen anual',    icon: CalendarRange },
  { href: '/revision',        label: 'Revisión',         icon: AlertCircle },
  { href: '/cuadratura',      label: 'Cuadratura',       icon: ShieldCheck },
  { href: '/configuracion',   label: 'Configuración',    icon: Settings },
]

export default function Sidebar() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-slate-800 bg-slate-950 px-4 md:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500">
            <Sparkles size={14} className="text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-tight text-white">Ejemplo MVP</p>
            <p className="text-[10px] leading-tight text-slate-400">Datos ficticios</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Abrir navegación"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="rounded-md p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-blue-400"
        >
          <Menu size={20} />
        </button>
      </header>

      {open && (
        <button
          type="button"
          aria-label="Cerrar navegación"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 md:hidden"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-full w-56 shrink-0 flex-col transition-transform duration-200 md:relative md:z-auto md:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}
        style={{ background: 'var(--sidebar-bg)', borderRight: '1px solid var(--sidebar-border)' }}
      >

      {/* Logo */}
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-6">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-blue-500 flex items-center justify-center shrink-0">
            <Sparkles size={14} className="text-white" />
          </div>
          <div>
            <p className="text-white font-semibold text-sm leading-tight">Ejemplo MVP</p>
            <p className="text-slate-400 text-xs leading-tight">Servicios S.L. · Demo</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Cerrar navegación"
          onClick={() => setOpen(false)}
          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white focus:outline-none focus:ring-2 focus:ring-blue-400 md:hidden"
        >
          <X size={18} />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href)
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={[
                'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all',
                active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800',
              ].join(' ')}
            >
              <Icon size={16} className="shrink-0" />
              {label}
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="px-4 py-4 border-t border-slate-800">
        <p className="mb-2 rounded-md bg-slate-800 px-2 py-1.5 text-center text-[10px] font-semibold text-slate-300">
          Datos 100% ficticios
        </p>
        <p className="text-[10px] text-slate-600 text-center">v1.0 · Portfolio</p>
      </div>
      </aside>
    </>
  )
}
