import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { KbDecisionBody, KbKind, KbProposal, KbProposalStatus } from '../api/types.ts'
import { useT } from '../i18n.tsx'
import { fmtDate } from '../format.ts'
import { isAdmin, useAction, useCurrent } from '../hooks.ts'
import { Button, Card, Empty, ErrorText, Loading, Page, Select, Status } from '../ui.tsx'


/** Confirming asks what kind of fact it is: a price or a legal fact goes stale, counted from today. */
function Decide({ p, decide }: { p: KbProposal; decide: { isPending: boolean; mutate: (b: KbDecisionBody & { id: string }) => void } }) {
  const { t } = useT()
  const [kind, setKind] = useState<KbKind | ''>('')
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="max-w-xs">
        <Select label={t.knowledge.kindLabel} value={kind} onChange={(e) => setKind(e.target.value as KbKind | '')}>
          <option value="">{t.knowledge.choose}</option>
          {Object.entries(t.knowledge.kind).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </Select>
      </div>
      <Button disabled={decide.isPending || !kind} onClick={() => kind && decide.mutate({ id: p.id, decision: 'confirm', kind })}>
        {t.knowledge.confirm}
      </Button>
      <Button variant="danger" disabled={decide.isPending} onClick={() => decide.mutate({ id: p.id, decision: 'reject' })}>
        {t.knowledge.reject}
      </Button>
    </div>
  )
}

export default function Knowledge() {
  const { me, tenantId } = useCurrent()
  const { t } = useT()
  const [status, setStatus] = useState<KbProposalStatus | ''>('proposed')
  const q = useQuery({ queryKey: ['kb', tenantId, status], queryFn: () => api.kbProposals({ tenantId, status }) })
  const decide = useAction(({ id, ...body }: KbDecisionBody & { id: string }) => api.decideKbProposal(id, body))
  const canDecide = isAdmin(me.user.role)
  return (
    <Page title={t.nav.knowledge}>
      <p className="mb-4 text-sm text-muted">
        {t.knowledge.intro}
      </p>
      <div className="mb-4 max-w-xs">
        <Select label={t.knowledge.statusLabel} value={status} onChange={(e) => setStatus(e.target.value as KbProposalStatus | '')}>
          <option value="">{t.knowledge.all}</option>
          {Object.entries(t.knowledge.status).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </Select>
      </div>
      <ErrorText error={q.error ?? decide.error} />
      {q.isPending ? (
        <Loading />
      ) : (q.data ?? []).length === 0 ? (
        <Empty>{t.knowledge.none}</Empty>
      ) : (
        <ul className="space-y-3">
          {q.data!.map((p) => (
            <li key={p.id}>
              <Card className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  <Status value={p.status} label={t.knowledge.status[p.status]} />
                  <span>{t.knowledge.source(p.source)}</span>
                  {p.createdAt && <span>{fmtDate(p.createdAt)}</span>}
                  {p.jobId && <Link to={`/trabajos/${p.jobId}`} className="text-accent underline">{t.knowledge.seeJob}</Link>}
                </div>
                <p className="whitespace-pre-wrap">{p.content}</p>
                <p className="text-sm text-muted">{t.knowledge.reason(p.reason ?? '')}</p>
                {p.kind && <p className="text-xs text-muted">{t.knowledge.kindLine(t.knowledge.kind[p.kind])}{p.confirmedAt && t.knowledge.confirmedOn(p.confirmedAt)}</p>}
                {canDecide && p.status === 'proposed' && <Decide p={p} decide={decide} />}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </Page>
  )
}
