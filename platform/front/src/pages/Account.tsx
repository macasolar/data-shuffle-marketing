// "Mi cuenta" for presence users: their companies with each one's progress, and where to add a new one.
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { api } from '../api/client.ts'
import type { CompanyProgress } from '../api/types.ts'
import { tally } from '../checklist/data.ts'
import { Ring } from '../checklist/icons.tsx'
import { effectiveStatus, fitGuide, profileSeen, QUESTIONS } from '../checklist/profile.ts'
import { useCompanyToken, useCurrent } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Loading, Page } from '../ui.tsx'
import { NewCompanyForm } from './Layout.tsx'

function CompanyCard({ company, current }: { company: CompanyProgress; current: boolean }) {
  const { t, lang } = useT()
  const navigate = useNavigate()
  const applyToken = useCompanyToken()
  const open = useMutation({
    mutationFn: () => api.switchCompany(company.id),
    onSuccess: async (r) => {
      await applyToken(r.token)
      navigate('/presencia')
    },
  })
  const guide = fitGuide(company.profile)
  const saved = new Map(company.progress.map((p) => [p.itemId, p.status]))
  const sum = tally(guide.sections.flatMap((s) => s.items), effectiveStatus(guide.fit, (id) => saved.get(id)))
  const model = QUESTIONS[0]!.options.find((o) => o.value === guide.answers.model)?.label[lang]
  return (
    <li className={`flex items-center gap-4 rounded-2xl border bg-surface p-5 ${current ? 'border-accent/60' : 'border-line'}`}>
      <Ring done={sum.done} total={sum.total} color="var(--color-accent)" label={company.name} size={64} />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-lg font-semibold">{company.name}</h2>
        <p className="text-sm text-muted">{t.presence.progress(sum.done, sum.total)}</p>
        {sum.essentialLeft > 0 && <p className="text-xs text-muted">{t.presence.essentialLeft(sum.essentialLeft)}</p>}
        <p className="mt-1 truncate text-xs text-muted">{profileSeen(company.profile) ? model : t.account.noProfile}</p>
        <ErrorText error={open.error} />
      </div>
      {current ? (
        <span className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent">{t.account.current}</span>
      ) : (
        <Button type="button" variant="secondary" disabled={open.isPending} onClick={() => open.mutate()}>{t.account.open}</Button>
      )}
    </li>
  )
}

export default function Account() {
  const { t } = useT()
  const { me, tenantId } = useCurrent()
  const q = useQuery({ queryKey: ['companies'], queryFn: api.companies })
  return (
    <Page title={t.nav.account}>
      <p className="-mt-2 mb-6 text-sm text-muted">{me.user.email}</p>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{t.account.companies}</h2>
      <ErrorText error={q.error} />
      {q.isPending ? (
        <Loading />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {(q.data ?? []).map((c) => <CompanyCard key={c.id} company={c} current={c.id === tenantId} />)}
        </ul>
      )}
      <Card className="mt-8 space-y-3">
        <h2 id="nueva-empresa" className="scroll-mt-24 text-lg font-semibold">{t.account.newCompany}</h2>
        <p className="text-sm text-muted">{t.account.newCompanyHelp}</p>
        <NewCompanyForm />
      </Card>
    </Page>
  )
}
