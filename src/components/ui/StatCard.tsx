import { cn } from '@/lib/utils'
import { LucideIcon } from 'lucide-react'

interface StatCardProps {
  label: string
  value: string
  sub?: string
  icon?: LucideIcon
  iconColor?: string
  trend?: 'up' | 'down' | 'neutral'
  pending?: boolean
  className?: string
}

export default function StatCard({
  label, value, sub, icon: Icon, iconColor = 'text-blue-500',
  trend, pending, className,
}: StatCardProps) {
  return (
    <div className={cn(
      'bg-white rounded-xl border border-slate-100 shadow-card p-5 flex flex-col gap-3',
      pending && 'border-amber-200 bg-amber-50/40',
      className,
    )}>
      <div className="flex items-start justify-between">
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide leading-tight">{label}</p>
        {Icon && (
          <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center bg-slate-50', pending && 'bg-amber-100')}>
            <Icon size={16} className={pending ? 'text-amber-500' : iconColor} />
          </div>
        )}
      </div>
      <div>
        <p className={cn(
          'text-2xl font-700 tracking-tight leading-none',
          pending ? 'text-amber-700' : 'text-slate-900',
        )}>
          {value}
        </p>
        {sub && <p className="text-xs text-slate-400 mt-1">{sub}</p>}
      </div>
      {trend && (
        <div className={cn(
          'text-xs font-medium',
          trend === 'up' ? 'text-emerald-600' : trend === 'down' ? 'text-red-500' : 'text-slate-400',
        )}>
          {trend === 'up' ? '↑' : trend === 'down' ? '↓' : '·'} vs mes anterior
        </div>
      )}
    </div>
  )
}
