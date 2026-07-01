'use client'

import { Inbox, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { ISSUE_LABEL, ISSUE_RECOMMENDATION } from '@/lib/useReviewContext'

/**
 * Contextual banner shown at the top of a destination page when the user
 * arrives from Revisión/Cuadratura (fromReview=true). Makes the exact problem
 * to resolve explicit and offers the recommended action. It NEVER changes any
 * data — resolving requires acting on the highlighted entity below.
 */
export default function ReviewBanner({
  issue,
  detail,
}: {
  issue?: string
  detail?: string
}) {
  const label = issue ? ISSUE_LABEL[issue] ?? 'Elemento a revisar' : 'Elemento a revisar'
  const recommendation = issue ? ISSUE_RECOMMENDATION[issue] : undefined

  return (
    <div className="flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
      <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center shrink-0">
        <Inbox size={16} className="text-blue-600" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-blue-900">
          Vienes desde Revisión: este es el problema que debes resolver.
        </p>
        <p className="text-sm text-blue-800 mt-0.5">
          <span className="font-medium">{label}.</span>
          {detail ? ` ${detail}` : ''}
        </p>
        {recommendation && (
          <p className="text-xs text-blue-700 mt-1 leading-relaxed">{recommendation}</p>
        )}
      </div>
      <Link
        href="/revision"
        className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
      >
        Volver a Revisión <ArrowRight size={11} />
      </Link>
    </div>
  )
}
