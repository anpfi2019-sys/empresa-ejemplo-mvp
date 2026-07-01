// Resolución de asignaciones habituales de trabajadoras a clientes.
//
// Modelo: ClientDefaultAssignment con vigencia temporal por rango [from, to].
//  - kind='default'                → habitual (titular + sustituta opcional).
//  - kind='temporary_substitution' → sustituta temporal en un rango, sin tocar la habitual.
//
// Invariante: para una fecha concreta hay como mucho UNA fila kind='default' activa.
// Si por algún motivo hubiera solapamiento, se elige la de inicio más reciente.

export interface DefaultAssignmentLike {
  id: string
  kind: string
  status: string
  primaryWorkerId: string | null
  substituteWorkerId: string | null
  weeklyHoursDefault: number | null
  monthlyHoursDefault: number | null
  effectiveFromMonth: number
  effectiveFromYear: number
  effectiveToMonth: number | null
  effectiveToYear: number | null
  notes?: string | null
  primaryWorker?: { id: string; name: string } | null
  substituteWorker?: { id: string; name: string } | null
}

export function monthIndex(month: number, year: number): number {
  return year * 12 + (month - 1)
}

export function fromMonthIndex(idx: number): { month: number; year: number } {
  return { month: (idx % 12) + 1, year: Math.floor(idx / 12) }
}

// ¿La fila cubre la fecha (month, year)? Considera solo filas activas.
export function rowCoversDate(row: DefaultAssignmentLike, month: number, year: number): boolean {
  if (row.status !== 'active') return false
  const idx = monthIndex(month, year)
  const fromIdx = monthIndex(row.effectiveFromMonth, row.effectiveFromYear)
  if (idx < fromIdx) return false
  if (row.effectiveToMonth != null && row.effectiveToYear != null) {
    const toIdx = monthIndex(row.effectiveToMonth, row.effectiveToYear)
    if (idx > toIdx) return false
  }
  return true
}

export interface ResolvedAssignment {
  activeDefault: DefaultAssignmentLike | null
  primaryWorker: { id: string; name: string } | null      // titular habitual
  substituteWorker: { id: string; name: string } | null   // sustituta habitual (del default)
  temporarySubstitute: { id: string; name: string } | null // sustituta temporal vigente este mes
  effectiveWorker: { id: string; name: string } | null     // quién trabaja realmente este mes
  weeklyHoursDefault: number | null
  monthlyHoursDefault: number | null
  isSubstituted: boolean
}

// Resuelve la asignación efectiva de un cliente para un mes concreto.
export function resolveClientAssignment(
  defaults: DefaultAssignmentLike[],
  month: number,
  year: number,
): ResolvedAssignment {
  // Default activo que cubre la fecha — el de inicio más reciente si hubiera varios.
  const coveringDefaults = defaults
    .filter(d => d.kind === 'default' && rowCoversDate(d, month, year))
    .sort((a, b) => monthIndex(b.effectiveFromMonth, b.effectiveFromYear) - monthIndex(a.effectiveFromMonth, a.effectiveFromYear))
  const activeDefault = coveringDefaults[0] ?? null

  // Sustitución temporal vigente este mes (la de inicio más reciente).
  const coveringSubs = defaults
    .filter(d => d.kind === 'temporary_substitution' && rowCoversDate(d, month, year))
    .sort((a, b) => monthIndex(b.effectiveFromMonth, b.effectiveFromYear) - monthIndex(a.effectiveFromMonth, a.effectiveFromYear))
  const tempSub = coveringSubs[0] ?? null

  const primaryWorker = activeDefault?.primaryWorker ?? null
  const substituteWorker = activeDefault?.substituteWorker ?? null
  const temporarySubstitute = tempSub?.substituteWorker ?? null
  const effectiveWorker = temporarySubstitute ?? primaryWorker

  return {
    activeDefault,
    primaryWorker,
    substituteWorker,
    temporarySubstitute,
    effectiveWorker,
    weeklyHoursDefault: activeDefault?.weeklyHoursDefault ?? null,
    monthlyHoursDefault: activeDefault?.monthlyHoursDefault ?? null,
    isSubstituted: !!temporarySubstitute,
  }
}

// ¿Tiene el cliente alguna asignación habitual activa (en cualquier fecha)?
// Sirve para no mostrar "Sin asignar" cuando existe habitual aunque ese mes
// concreto no tenga WorkAssignment confirmado.
export function hasAnyActiveDefault(defaults: DefaultAssignmentLike[]): boolean {
  return defaults.some(d => d.kind === 'default' && d.status === 'active' && d.primaryWorkerId)
}

// Nombres de trabajadoras habituales (titular + sustituta) en cualquier vigencia activa.
export function habitualWorkerNames(defaults: DefaultAssignmentLike[]): string[] {
  const names = new Set<string>()
  for (const d of defaults) {
    if (d.status !== 'active') continue
    if (d.primaryWorker?.name) names.add(d.primaryWorker.name)
    if (d.substituteWorker?.name) names.add(d.substituteWorker.name)
  }
  return [...names]
}
