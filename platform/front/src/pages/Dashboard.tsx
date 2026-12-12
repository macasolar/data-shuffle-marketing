// "Mi panel": every company of the user with its progress, the next tasks across them and the AI usage.
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api/client.ts'
import type { CompanyProgress } from '../api/types.ts'
import { itemHref, tally } from '../checklist/data.ts'
import { Ring } from '../checklist/icons.tsx'
import { nextTasks } from '../checklist/next.ts'
import { effectiveStatus, fitGuide, profileSeen } from '../checklist/profile.ts'
import { isPlatformAdmin, useCurrent, useEnterCompany } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Card, ErrorText, Loading, Page } from '../ui.tsx'
import { NewCompanyForm } from './Layout.tsx'

const usd = (n: number) => `$${n.toFixed(2)}`

function CompanyCard({ company, current, onOpen }: { company: CompanyProgress; current: boolean; onOpen: (path: string) => void }) {
  const { t } = useT()
  const seen = profileSeen(company.profile)
  const guide = fitGuide(company.profile)
  const saved = new Map(company.progress.map((p) => [p.itemId, p.status]))
  const sum = tally(guide.sections.flatMap((s) => s.items), effectiveStatus(guide.fit, (id) => saved.get(id)))
  const site = company.profile.site
  const help = company.helpRequests ?? 0
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(seen ? '/presencia/plan' : '/presencia/perfil')}
        className={`flex w-full items-center gap-4 rounded-2xl border bg-surface p-5 text-left hover:border-accent ${current ? 'border-accent/60' : 'border-line'}`}
      >
        {seen && <Ring done={sum.done} total={sum.total} color="var(--color-accent)" label={company.name} size={64} />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-semibold">{company.name}</span>
          {site && <span className="block truncate text-xs text-muted">{site}</span>}
          <span className="block text-sm text-muted">{seen ? t.presence.progress(sum.done, sum.total) : t.dashboard.noProfile}</span>
          {help > 0 && <span className="block text-xs text-amber-200">{t.dashboard.helpRequests(help)}</span>}
        </span>
        {company.role && (
          <span className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent">{company.role === 'owner' ? t.dashboard.owner : t.dashboard.editor}</span>
        )}
      </button>
    </li>
  )
}

export default function Dashboard() {
  const { t, lang } = useT()
  const { me, tenantId, selectTenant } = useCurrent()
  const navigate = useNavigate()
  const enter = useEnterCompany()
  const [adding, setAdding] = useState(false)
  const admin = isPlatformAdmin(me.user.role)
  const q = useQuery({ queryKey: ['companies'], queryFn: api.companies })
  const usage = useQuery({ queryKey: ['usage'], queryFn: api.usage })
  const go = useMutation({
    mutationFn: async ({ id, path }: { id: string; path: string }) => {
      await enter(id)
      navigate(path)
    },
  })
  const companies = q.data ?? []
  const tasks = nextTasks(companies)
  const name = me.user.email.split('@')[0]!
  return (
    <Page title={t.dashboard.greeting(name)}>
      <p className="-mt-2 mb-6 text-sm text-muted">{t.dashboard.intro}</p>
      <ErrorText error={q.error ?? go.error} />
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{t.dashboard.companies}</h2>
      {q.isPending ? (
        <Loading />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {companies.map((c) => (
            <CompanyCard key={c.id} company={c} current={c.id === tenantId} onOpen={(path) => go.mutate({ id: c.id, path })} />
          ))}
          <li>
            {adding ? (
              <Card className="space-y-2">
                <NewCompanyForm onDone={() => setAdding(false)} select={admin ? selectTenant : undefined} />
              </Card>
            ) : (
              <button type="button" onClick={() => setAdding(true)} className="flex h-full min-h-24 w-full items-center justify-center rounded-2xl border border-dashed border-line p-5 text-muted hover:border-accent hover:text-ink">
                + {t.dashboard.newCompany}
              </button>
            )}
          </li>
        </ul>
      )}
      <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wider text-muted">{t.dashboard.thisWeek}</h2>
      {tasks.length === 0 ? (
        !q.isPending && <p className="text-sm text-muted">{t.dashboard.noTasks}</p>
      ) : (
        <ul className="space-y-2">
          {tasks.map((x) => (
            <li key={`${x.company.id}-${x.id}`}>
              <button
                type="button"
                onClick={() => go.mutate({ id: x.company.id, path: itemHref(x.id) })}
                className="flex w-full flex-wrap items-center gap-x-3 rounded-lg border border-line bg-surface px-4 py-2.5 text-left text-sm hover:border-accent"
              >
                <span className="text-xs text-muted">{x.company.name}</span>
                <span className="min-w-0 flex-1 font-medium">{x.title[lang]}</span>
                <span className="text-xs text-muted">{t.presence.who[x.effort.who]} · {x.effort.time[lang]}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {usage.data && (
        <p className="mt-8 text-sm text-muted">{t.dashboard.usage(usd(usage.data.spentUsd), usage.data.limitUsd === null ? null : usd(usage.data.limitUsd))}</p>
      )}
    </Page>
  )
}
