import { cn } from '@/lib/utils'

type BadgeVariant = 'pending' | 'validated' | 'error' | 'duplicate' | 'ignored' | 'info' | 'warning' | 'success'

const STYLES: Record<BadgeVariant, string> = {
  pending:   'bg-amber-50 text-amber-700 border-amber-200',
  validated: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  error:     'bg-red-50 text-red-600 border-red-200',
  duplicate: 'bg-purple-50 text-purple-700 border-purple-200',
  ignored:   'bg-slate-100 text-slate-500 border-slate-200',
  info:      'bg-blue-50 text-blue-700 border-blue-200',
  warning:   'bg-amber-50 text-amber-700 border-amber-200',
  success:   'bg-emerald-50 text-emerald-700 border-emerald-200',
}

const LABELS: Partial<Record<string, string>> = {
  pending:   'Pendiente',
  validated: 'Validada',
  error:     'Error',
  duplicate: 'Duplicada',
  ignored:   'Ignorada',
}

interface BadgeProps {
  status?: BadgeVariant
  label?: string
  className?: string
}

export default function Badge({ status = 'info', label, className }: BadgeProps) {
  return (
    <span className={cn(
      'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border',
      STYLES[status],
      className,
    )}>
      {label ?? LABELS[status] ?? status}
    </span>
  )
}
