// Placeholder legal pages: public, draft notice only. Real text comes from José's legal review.
import { Link } from 'react-router'
import { useT } from '../i18n.tsx'
import { LangSwitch } from '../ui.tsx'

export default function Legal({ kind }: { kind: 'terms' | 'privacy' }) {
  const { t } = useT()
  const l = t.legal
  return (
    <main className="mx-auto mt-16 max-w-2xl px-4 pb-16">
      <div className="mb-6 flex items-center gap-3">
        <img src="/iapuru-symbol-on-dark.svg" alt="" className="h-10 w-10" />
        <h1 className="text-2xl font-semibold">{l[kind]}</h1>
        <div className="ml-auto">
          <LangSwitch />
        </div>
      </div>
      <p role="note" className="mb-6 rounded-md border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-sm text-amber-300">{l.draft}</p>
      {l.sections.map((s) => (
        <section key={s} className="mb-4">
          <h2 className="text-lg font-semibold">{s}</h2>
          <p className="text-sm text-muted">{l.tbd}</p>
        </section>
      ))}
      <Link to="/" className="text-sm text-accent underline">{l.back}</Link>
    </main>
  )
}
