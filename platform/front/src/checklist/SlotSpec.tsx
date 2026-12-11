// What a brand kit slot is and its rules (sizes, formats, limits), with the official pages they come from.
import { useT } from '../i18n.tsx'
import { Glyph } from './icons.tsx'
import { KIT_SPECS } from './kit.ts'

const host = (url: string) => new URL(url).hostname.replace(/^www\./, '')

export function SlotSpec({ id, open = false }: { id: string; open?: boolean }) {
  const { t, lang } = useT()
  const spec = KIT_SPECS[id]
  if (!spec) return null
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">{spec.description[lang]}</p>
      {spec.rules[lang].length > 0 && (
        <details open={open} className="group/spec rounded-lg border border-line bg-bg/40">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-muted [&::-webkit-details-marker]:hidden">
            <Glyph name="check" className="h-3.5 w-3.5 text-[var(--g)]" />
            {t.presence.specRules}
            <span className="ml-auto transition-transform group-open/spec:rotate-90" aria-hidden>›</span>
          </summary>
          <ul className="space-y-1.5 px-3 pb-3 text-sm">
            {spec.rules[lang].map((r, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--g)]" aria-hidden />
                <span>{r}</span>
              </li>
            ))}
          </ul>
          {spec.sources.length > 0 && (
            <p className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line px-3 py-2 text-xs text-muted">
              <span>{t.presence.specSources}:</span>
              {spec.sources.map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="underline hover:text-ink">{host(u)}</a>
              ))}
            </p>
          )}
        </details>
      )}
    </div>
  )
}
