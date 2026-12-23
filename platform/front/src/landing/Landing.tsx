import { type CSSProperties, useEffect } from 'react'
import { getToken } from '../api/client.ts'
import { Glyph } from '../checklist/icons.tsx'
import { useT } from '../i18n.tsx'
import { GROUP_COLOR, PRESENCE_GROUPS } from '../logic.ts'
import { LangSwitch } from '../ui.tsx'
import * as c from './content.ts'

const year = new Date().getFullYear()
const wrap = 'mx-auto w-full max-w-6xl px-4 sm:px-6'
const btn = 'inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium'
const primary = `${btn} bg-accent text-bg hover:brightness-110`
const secondary = `${btn} border border-line bg-surface text-ink hover:bg-line`
// The six task-group colours of the tool, so the landing looks like what you get.
const COLORS = PRESENCE_GROUPS.map((g) => GROUP_COLOR[g.id])
const color = (i: number) => COLORS[i % COLORS.length]!
const tint = (c: string) => ({ '--g': c }) as CSSProperties
const RAINBOW = `linear-gradient(90deg, ${COLORS.join(', ')})`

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
  const stageColor = [GROUP_COLOR.base, GROUP_COLOR.local, GROUP_COLOR.social]
  return (
    <div role="img" aria-label={h.mockTitle[lang]} className="relative rounded-2xl border border-line bg-surface p-5 shadow-2xl shadow-black/40">
      <div className="mb-4 flex items-center justify-between">
        <span className="font-display font-semibold">{h.mockTitle[lang]}</span>
        <span className="font-mono text-xs text-muted">{h.mockProgress[lang]} 38%</span>
      </div>
      <div className="mb-5 flex h-2 gap-1 overflow-hidden rounded-full bg-line">
        <div className="h-full w-[16%] rounded-full" style={{ background: stageColor[0] }} />
        <div className="h-full w-[14%] rounded-full" style={{ background: stageColor[1] }} />
        <div className="h-full w-[8%] rounded-full" style={{ background: stageColor[2] }} />
      </div>
      <div className="mb-5 grid grid-cols-3 gap-2 text-center text-xs">
        {h.mockStages[lang].map((st, i) => (
          <div key={st} style={tint(stageColor[i]!)} className={`rounded-lg border px-2 py-2 ${i === 0 ? 'border-[var(--g)] bg-[var(--g)]/15 text-ink' : 'border-line text-muted'}`}>
            <span className="font-semibold text-[var(--g)]">{i + 1}.</span> {st}
          </div>
        ))}
      </div>
      <p className="mb-2 text-xs uppercase tracking-wide text-muted">{h.mockNextLabel[lang]}</p>
      <ul className="space-y-2">
        {h.mockNext[lang].map((x, i) => (
          <li key={x} style={tint(stageColor[i]!)} className="flex items-center gap-3 rounded-lg border border-line bg-bg px-3 py-2 text-sm">
            <span className={`h-4 w-4 shrink-0 rounded-full border-2 border-[var(--g)] ${i === 0 ? 'bg-[var(--g)]' : ''}`} />{x}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** "La memoria de tu negocio": the business in the middle, feeding every place it shows up. */
function MemoryDiagram({ lang }: { lang: c.Lang }) {
  const m = c.memory
  const W = 720
  const H = 400
  const cx = W / 2
  const cy = H / 2
  // Nodes on an ellipse around the centre card, three per side.
  const pos = m.nodes.map((_, i) => {
    const a = (Math.PI * 2 * (i + 0.5)) / m.nodes.length - Math.PI / 2
    return { x: cx + Math.cos(a) * 250, y: cy + Math.sin(a) * 160 }
  })
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${m.center[lang]}: ${m.nodes.map((n) => n.t[lang]).join(', ')}`} className="h-auto w-full">
      <defs>
        <radialGradient id="mem-glow"><stop offset="0%" stopColor={GROUP_COLOR.base} stopOpacity="0.35" /><stop offset="100%" stopColor={GROUP_COLOR.base} stopOpacity="0" /></radialGradient>
      </defs>
      <circle cx={cx} cy={cy} r={170} fill="url(#mem-glow)" />
      {pos.map((p, i) => (
        <line key={i} x1={cx} y1={cy} x2={p.x} y2={p.y} stroke={GROUP_COLOR[m.nodes[i]!.group]} strokeWidth={2} strokeDasharray="6 6" opacity={0.7} />
      ))}
      <rect x={cx - 120} y={cy - 78} width={240} height={156} rx={18} fill="var(--color-surface)" stroke={GROUP_COLOR.base} strokeWidth={2} />
      <text x={cx} y={cy - 44} textAnchor="middle" fill="var(--color-ink)" fontSize={20} fontWeight={600}>{m.center[lang]}</text>
      {m.centerItems[lang].map((t, i) => (
        <text key={t} x={cx} y={cy - 12 + i * 22} textAnchor="middle" fill="var(--color-muted)" fontSize={14}>{t}</text>
      ))}
      {pos.map((p, i) => {
        const n = m.nodes[i]!
        const col = GROUP_COLOR[n.group]
        const w = Math.max(124, n.t[lang].length * 8.6 + 44)
        return (
          <g key={n.t.es}>
            <rect x={p.x - w / 2} y={p.y - 20} width={w} height={40} rx={20} fill="var(--color-bg)" stroke={col} strokeWidth={2} />
            <circle cx={p.x - w / 2 + 18} cy={p.y} r={5} fill={col} />
            <text x={p.x + 6} y={p.y + 5} textAnchor="middle" fill="var(--color-ink)" fontSize={14}>{n.t[lang]}</text>
          </g>
        )
      })}
    </svg>
  )
}

export default function Landing() {
  const { lang } = useT()
  // Signed in: the sign-up buttons lead to the dashboard instead.
  const signedIn = !!getToken()
  const start = signedIn ? c.href.panel : c.href.signup
  // The connector lives on the app's host (APP_BASE when the landing moves elsewhere).
  const mcpUrl = `${c.APP_BASE || location.origin}/api/mcp`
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
            <img src="/iapuru-horizontal-on-dark.svg" alt="iapuru" className="h-8 w-auto" />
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
        <section className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            {COLORS.map((col, i) => (
              <div key={col} className="absolute h-72 w-72 rounded-full opacity-20 blur-3xl" style={{ background: col, left: `${(i * 17) % 90}%`, top: `${i % 2 ? 55 : 5}%` }} />
            ))}
          </div>
          <div className={`${wrap} relative grid items-center gap-12 py-16 md:grid-cols-2 md:py-24`}>
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface/70 px-3 py-1 text-xs text-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: RAINBOW }} />{c.hero.eyebrow[lang]}
            </p>
            <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              {c.hero.h1[lang]}, <span className="bg-clip-text text-transparent" style={{ backgroundImage: RAINBOW }}>{c.hero.h1Accent[lang]}</span>
            </h1>
            <p className="mt-5 max-w-lg text-lg text-muted">{c.hero.sub[lang]}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={start} className={primary}>{c.ui.cta[lang]}</a>
              <a href="#como" className={secondary}>{c.ui.see[lang]}</a>
            </div>
          </div>
          <PlanMock lang={lang} />
          </div>
        </section>

        <section aria-labelledby="problema" className="border-y border-line bg-surface/40 py-16">
          <div className={wrap}>
            <Heading id="problema">{c.problems.title[lang]}</Heading>
            <div className="grid gap-4 md:grid-cols-3">
              {c.problems.items.map((p, i) => (
                <div key={p.t.es} style={tint(color(i * 2))} className="rounded-xl border border-line border-t-4 border-t-[var(--g)] bg-surface p-5">
                  <h3 className="font-semibold">{p.t[lang]}</h3>
                  <p className="mt-2 text-sm text-muted">{p.d[lang]}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="memoria-h" className="py-20">
          <div className={`${wrap} grid items-center gap-10 lg:grid-cols-[2fr_3fr]`}>
            <Heading id="memoria-h" sub={c.memory.sub[lang]}>{c.memory.title[lang]}</Heading>
            <div className="hidden sm:block"><MemoryDiagram lang={lang} /></div>
            {/* Small screens: the same idea stacked, so the text stays readable. */}
            <div className="space-y-3 sm:hidden">
              <div className="rounded-2xl border-2 p-4 text-center" style={{ borderColor: GROUP_COLOR.base }}>
                <p className="font-semibold">{c.memory.center[lang]}</p>
                <p className="mt-1 text-sm text-muted">{c.memory.centerItems[lang].join(' · ')}</p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {c.memory.nodes.map((n) => (
                  <span key={n.t.es} style={tint(GROUP_COLOR[n.group])} className="inline-flex items-center gap-2 rounded-full border-2 border-[var(--g)] px-3 py-1 text-sm">
                    <span className="h-2 w-2 rounded-full bg-[var(--g)]" />{n.t[lang]}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section id="como" aria-labelledby="como-h" className="scroll-mt-20 py-20">
          <div className={wrap}>
            <Heading id="como-h">{c.how.title[lang]}</Heading>
            <ol className="relative grid gap-6 md:grid-cols-2 lg:grid-cols-4">
              <div aria-hidden className="absolute left-6 right-6 top-6 hidden h-1 rounded-full opacity-60 lg:block" style={{ background: RAINBOW }} />
              {c.how.steps.map((s, i) => (
                <li key={s.t.es} style={tint(color(i))} className="relative">
                  <span className="relative flex h-12 w-12 items-center justify-center rounded-full border-4 border-bg bg-[var(--g)] font-display text-lg font-semibold text-bg">{i + 1}</span>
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
              {c.covers.groups.map((g, i) => (
                <div key={g.t.es} style={tint(color(i))} className="flex gap-4 rounded-xl border border-line bg-surface p-5 transition-colors hover:border-[var(--g)]">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--g)]/15 text-[var(--g)] ring-1 ring-[var(--g)]/40"><Glyph name={g.glyph} /></span>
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
              {c.features.items.map((f, i) => (
                <div key={f.t.es} style={tint(color(i))}>
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--g)]/15 text-[var(--g)]"><Glyph name={f.glyph} className="h-6 w-6" /></span>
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

        <section id="tu-ia" aria-labelledby="tu-ia-h" className="scroll-mt-20 border-y border-line bg-surface/40 py-20">
          <div className={wrap}>
            <Heading id="tu-ia-h" sub={c.connect.sub[lang]}>{c.connect.title[lang]}</Heading>
            <div className="grid gap-10 lg:grid-cols-2">
              <div>
                <ol className="space-y-4">
                  {c.connect.steps.map((st, i) => (
                    <li key={st.t.es} style={tint(color(i + 1))} className="flex gap-4">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--g)] font-semibold text-bg">{i + 1}</span>
                      <div className="min-w-0">
                        <h3 className="font-semibold">{st.t[lang]}</h3>
                        <p className="mt-1 text-sm text-muted">{st.d[lang]}</p>
                        {i === 1 && <code className="mt-2 inline-block break-all rounded-md border border-[var(--g)]/50 bg-bg px-2 py-1 font-mono text-sm text-[var(--g)]">{`claude mcp add --transport http iapuru ${mcpUrl}`}</code>}
                      </div>
                    </li>
                  ))}
                </ol>
                <p className="mt-4 text-sm text-muted">{c.connect.updateNote[lang]}</p>
                <p className="mt-6 text-sm font-semibold">{c.connect.askTitle[lang]}</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {c.connect.asks[lang].map((q, i) => (
                    <li key={q} style={tint(color(i + 3))} className="rounded-full border border-[var(--g)]/50 px-3 py-1 text-sm">{q}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-4">
                <div role="img" aria-label={c.connect.chatUser[lang]} className="rounded-2xl border border-line bg-bg p-5">
                  <span className="rounded bg-line px-2 py-0.5 text-xs text-muted">{c.ui.example[lang]}</span>
                  <p className="ml-auto mt-3 w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-[#38bdf8]/20 px-4 py-2 text-sm">{c.connect.chatUser[lang]}</p>
                  <p className="mt-3 w-fit max-w-[85%] rounded-2xl rounded-bl-sm border border-line bg-surface px-4 py-2 text-sm text-muted">{c.connect.chatBot[lang]}</p>
                </div>
                <div className="rounded-2xl border border-line bg-surface p-5">
                  <h3 className="font-semibold">{c.connect.devTitle[lang]}</h3>
                  <ul className="mt-3 space-y-2 text-sm">
                    {c.connect.dev[lang].map((d, i) => (
                      <li key={d} className="flex gap-2"><span aria-hidden style={{ color: color(i) }}>+</span>{d}</li>
                    ))}
                  </ul>
                  <a href={`${c.APP_BASE}/api/v1/docs`} target="_blank" rel="noreferrer" className="mt-4 inline-block text-sm text-accent underline">{c.connect.docs[lang]}</a>
                </div>
                <p className="text-sm text-muted">{c.connect.plan[lang]}</p>
              </div>
            </div>
          </div>
        </section>

        <section id="precios" aria-labelledby="precios-h" className="scroll-mt-20 py-20">
          <div className={wrap}>
            <Heading id="precios-h">{c.pricing.title[lang]}</Heading>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {c.plans.map((p) => (
                <div key={p.id} className={`flex flex-col rounded-xl border bg-surface p-5 ${p.highlighted ? 'border-accent' : 'border-line'}`}>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">{p.name[lang]}</h3>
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
          <div className={`${wrap} relative overflow-hidden rounded-2xl border border-line bg-surface px-6 py-14 text-center`}>
            <div aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ background: RAINBOW }} />
            <h2 className="text-3xl font-semibold sm:text-4xl">{c.final.h[lang]}</h2>
            <p className="mx-auto mt-3 max-w-md text-muted">{c.final.p[lang]}</p>
            <a href={start} className={`${primary} mt-8`}>{c.ui.cta[lang]}</a>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-8 text-sm text-muted">
        <div className={`${wrap} flex flex-wrap items-center gap-x-6 gap-y-3`}>
          <span className="flex items-center gap-2 text-ink"><img src="/iapuru-symbol-on-dark.svg" alt="" className="h-6 w-6" /><span className="font-display font-semibold">iapuru</span></span>
          <span>{c.footer.maker[lang]}</span>
          <span>© {year} {c.footer.company}</span>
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

