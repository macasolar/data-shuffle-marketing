import { useEffect } from 'react'
import { getToken } from '../api/client.ts'
import { Glyph } from '../checklist/icons.tsx'
import { useT } from '../i18n.tsx'
import { LangSwitch } from '../ui.tsx'
import * as c from './content.ts'

const year = new Date().getFullYear()
const wrap = 'mx-auto w-full max-w-6xl px-4 sm:px-6'
const btn = 'inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium'
const primary = `${btn} bg-accent text-bg hover:brightness-110`
const secondary = `${btn} border border-line bg-surface text-ink hover:bg-line`

function Heading({ id, children, sub }: { id: string; children: string; sub?: string }) {
  return (
    <div className="mb-10 max-w-2xl">
      <h2 id={id} className="text-3xl font-semibold tracking-tight sm:text-4xl">{children}</h2>
      {sub && <p className="mt-3 text-muted">{sub}</p>}
    </div>
  )
}

function PlanMock({ lang }: { lang: c.Lang }) {
  const h = c.hero
  return (
    <div role="img" aria-label={h.mockTitle[lang]} className="rounded-xl border border-line bg-surface p-5 shadow-2xl shadow-black/40">
      <div className="mb-4 flex items-center justify-between">
        <span className="font-display font-semibold">{h.mockTitle[lang]}</span>
        <span className="font-mono text-xs text-muted">{h.mockProgress[lang]} 38%</span>
      </div>
      <div className="mb-5 h-2 overflow-hidden rounded-full bg-line"><div className="h-full w-[38%] rounded-full bg-accent" /></div>
      <div className="mb-5 grid grid-cols-3 gap-2 text-center text-xs">
        {h.mockStages[lang].map((s, i) => (
          <div key={s} className={`rounded-md border px-2 py-2 ${i === 0 ? 'border-accent text-ink' : 'border-line text-muted'}`}>{i + 1}. {s}</div>
        ))}
      </div>
      <p className="mb-2 text-xs uppercase tracking-wide text-muted">{h.mockNextLabel[lang]}</p>
      <ul className="space-y-2">
        {h.mockNext[lang].map((x) => (
          <li key={x} className="flex items-center gap-3 rounded-md border border-line bg-bg px-3 py-2 text-sm">
            <span className="h-4 w-4 shrink-0 rounded-full border border-muted" />{x}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function Landing() {
  const { lang } = useT()
  // Signed in: the sign-up buttons lead to the dashboard instead.
  const signedIn = !!getToken()
  const start = signedIn ? c.href.panel : c.href.signup
  useEffect(() => {
    const prev = document.title
    document.title = c.ui.title[lang]
    return () => { document.title = prev }
  }, [lang])
  return (
    <div className="min-h-screen scroll-smooth">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
        <div className={`${wrap} flex flex-wrap items-center gap-x-6 gap-y-2 py-3`}>
          <a href="#top" className="flex items-center gap-2 font-display font-semibold">
            <img src="/logo.svg" alt="" className="h-7 w-7" />Data-Shuffle
          </a>
          <nav aria-label={c.ui.menu[lang]} className="order-last flex w-full gap-5 overflow-x-auto text-sm text-muted md:order-none md:w-auto">
            {c.nav.map((n) => <a key={n.id} href={`#${n.id}`} className="whitespace-nowrap hover:text-ink">{n.label[lang]}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <LangSwitch />
            {!signedIn && <a href={c.href.login} className="hidden text-sm text-muted hover:text-ink sm:inline">{c.ui.login[lang]}</a>}
            <a href={start} className={primary}>{(signedIn ? c.ui.panel : c.ui.cta)[lang]}</a>
          </div>
        </div>
      </header>

      <main id="top">
        <section className={`${wrap} grid items-center gap-12 py-16 md:grid-cols-2 md:py-24`}>
          <div>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{c.hero.h1[lang]}</h1>
            <p className="mt-5 max-w-lg text-lg text-muted">{c.hero.sub[lang]}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={start} className={primary}>{c.ui.cta[lang]}</a>
              <a href="#como" className={secondary}>{c.ui.see[lang]}</a>
            </div>
          </div>
          <PlanMock lang={lang} />
        </section>

        <section aria-labelledby="problema" className="border-y border-line bg-surface/40 py-16">
          <div className={wrap}>
            <Heading id="problema">{c.problems.title[lang]}</Heading>
            <div className="grid gap-4 md:grid-cols-3">
              {c.problems.items.map((p) => (
                <div key={p.t.es} className="rounded-xl border border-line bg-surface p-5">
                  <h3 className="font-semibold">{p.t[lang]}</h3>
                  <p className="mt-2 text-sm text-muted">{p.d[lang]}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="como" aria-labelledby="como-h" className="scroll-mt-20 py-20">
          <div className={wrap}>
            <Heading id="como-h">{c.how.title[lang]}</Heading>
            <ol className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {c.how.steps.map((s, i) => (
                <li key={s.t.es} className="rounded-xl border border-line bg-surface p-5">
                  <span className="font-mono text-sm text-accent">0{i + 1}</span>
                  <h3 className="mt-2 font-semibold">{s.t[lang]}</h3>
                  <p className="mt-2 text-sm text-muted">{s.d[lang]}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="incluye" aria-labelledby="incluye-h" className="scroll-mt-20 border-y border-line bg-surface/40 py-20">
          <div className={wrap}>
            <Heading id="incluye-h" sub={c.covers.sub[lang]}>{c.covers.title[lang]}</Heading>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {c.covers.groups.map((g) => (
                <div key={g.t.es} className="flex gap-4 rounded-xl border border-line bg-surface p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-bg text-accent"><Glyph name={g.glyph} /></span>
                  <div>
                    <h3 className="font-semibold">{g.t[lang]}</h3>
                    <p className="mt-1 text-sm text-muted">{g.d[lang]}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="feat-h" className="py-20">
          <div className={wrap}>
            <Heading id="feat-h">{c.features.title[lang]}</Heading>
            <div className="grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {c.features.items.map((f) => (
                <div key={f.t.es}>
                  <span className="text-accent"><Glyph name={f.glyph} className="h-6 w-6" /></span>
                  <h3 className="mt-3 font-semibold">{f.t[lang]}</h3>
                  <p className="mt-1 text-sm text-muted">{f.d[lang]}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {c.SHOW_TESTIMONIALS && (
        <section aria-labelledby="testi-h" className="border-y border-line bg-surface/40 py-20">
          <div className={wrap}>
            <Heading id="testi-h">{c.testimonials.title[lang]}</Heading>
            <div className="grid gap-4 md:grid-cols-3">
              {c.testimonials.items.map((q, i) => (
                <figure key={i} className="rounded-xl border border-line bg-surface p-5">
                  <span className="rounded bg-line px-2 py-0.5 text-xs text-muted">{c.ui.example[lang]}</span>
                  <blockquote className="mt-3 text-sm">{q.quote[lang]}</blockquote>
                  <figcaption className="mt-3 text-sm text-muted">{q.who[lang]}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>
        )}

        <section id="precios" aria-labelledby="precios-h" className="scroll-mt-20 py-20">
          <div className={wrap}>
            <Heading id="precios-h">{c.pricing.title[lang]}</Heading>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {c.plans.map((p) => (
                <div key={p.id} className={`flex flex-col rounded-xl border bg-surface p-5 ${p.highlighted ? 'border-accent' : 'border-line'}`}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">{p.name}</h3>
                    {p.highlighted && <span className="rounded bg-accent px-2 py-0.5 text-xs font-medium text-bg">{c.ui.popular[lang]}</span>}
                  </div>
                  <p className="mt-3"><span className="font-display text-4xl font-semibold">${p.priceUsd}</span>{p.priceUsd > 0 && <span className="text-sm text-muted">{c.ui.perMonth[lang]}</span>}</p>
                  <p className="mt-1 text-sm text-muted">{p.tagline[lang]}</p>
                  <ul className="mt-4 flex-1 space-y-2 text-sm">
                    {p.features.map((f) => (
                      <li key={f.t.es} className="flex gap-2"><span aria-hidden className="text-accent">+</span>{f.t[lang]}{f.soon && <span className="ml-1 self-start rounded bg-line px-1.5 py-0.5 text-xs text-muted">{c.ui.soon[lang]}</span>}</li>
                    ))}
                  </ul>
                  {p.dev && <p className="mt-3 text-xs text-muted">{p.dev[lang]}</p>}
                  <a href={start} className={`mt-6 ${p.highlighted ? primary : secondary}`}>{p.cta[lang]}</a>
                </div>
              ))}
            </div>
            <p className="mt-6 text-sm text-muted">{c.pricing.note[lang]}</p>
          </div>
        </section>

        <section id="preguntas" aria-labelledby="faq-h" className="scroll-mt-20 border-t border-line bg-surface/40 py-20">
          <div className={`${wrap} max-w-3xl`}>
            <Heading id="faq-h">{c.faq.title[lang]}</Heading>
            <div className="divide-y divide-line rounded-xl border border-line bg-surface">
              {c.faq.items.map((f) => (
                <details key={f.q.es} className="group p-5">
                  <summary className="cursor-pointer font-medium">{f.q[lang]}</summary>
                  <p className="mt-3 text-sm text-muted">{f.a[lang]}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="py-20">
          <div className={`${wrap} rounded-2xl border border-line bg-surface px-6 py-14 text-center`}>
            <h2 className="text-3xl font-semibold sm:text-4xl">{c.final.h[lang]}</h2>
            <p className="mx-auto mt-3 max-w-md text-muted">{c.final.p[lang]}</p>
            <a href={start} className={`${primary} mt-8`}>{c.ui.cta[lang]}</a>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8 text-sm text-muted">
        <div className={`${wrap} flex flex-wrap items-center gap-x-6 gap-y-3`}>
          <span className="flex items-center gap-2 text-ink"><img src="/logo.svg" alt="" className="h-6 w-6" />Data-Shuffle</span>
          <span>© {year} {c.footer.company}. {c.footer.tag[lang]}</span>
          {!signedIn && <a href={c.href.login} className="hover:text-ink">{c.ui.login[lang]}</a>}
          <a href={start} className="hover:text-ink">{c.ui.cta[lang]}</a>
          <a href="/terminos" className="hover:text-ink">{c.legal.terms[lang]}</a>
          <a href="/privacidad" className="hover:text-ink">{c.legal.privacy[lang]}</a>
          <span className="ml-auto font-mono text-xs">v{import.meta.env.VITE_APP_VERSION}</span>
        </div>
      </footer>
    </div>
  )
}

