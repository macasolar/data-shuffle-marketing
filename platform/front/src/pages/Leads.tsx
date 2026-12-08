import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import type { CreateLeadBody, LeadChannel, LeadStatus, UpdateLeadBody } from '../api/types.ts'
import { fmtDate, fmtUsd, formValues } from '../format.ts'
import { useT } from '../i18n.tsx'
import { useAction, useCurrent } from '../hooks.ts'
import { Button, Card, Empty, ErrorText, Field, Loading, Page, PickTenant, Select, Table, TextArea } from '../ui.tsx'


export default function Leads() {
  const { tenantId } = useCurrent()
  const { t } = useT()
  const q = useQuery({ queryKey: ['leads', tenantId], queryFn: () => api.leads(tenantId), enabled: !!tenantId })
  const create = useAction(api.createLead)
  const update = useAction(({ id, ...body }: UpdateLeadBody & { id: string }) => api.updateLead(id, body))
  if (!tenantId) return <Page title={t.nav.leads}><PickTenant /></Page>
  return (
    <Page title={t.nav.leads}>
      <div className="space-y-6">
        <Card>
          <h2 className="mb-1 text-lg font-semibold">{t.leads.register}</h2>
          <p className="mb-3 text-sm text-muted">
            {t.leads.intro}
          </p>
          <form
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault()
              const v = formValues(e.currentTarget)
              const form = e.currentTarget
              const body: CreateLeadBody = {
                tenantId,
                channel: v.channel as LeadChannel,
                contact: v.contact!.trim(),
                ...(v.ref?.trim() && { ref: v.ref.trim() }),
                ...(v.notes?.trim() && { notes: v.notes.trim() }),
                ...(v.value && { valueUsd: Number(v.value) }),
              }
              create.mutate(body, { onSuccess: () => form.reset() })
            }}
          >
            <Field label={t.leads.contact} name="contact" required hint={t.leads.contactHint} />
            <Select label={t.leads.channelLabel} name="channel" defaultValue="whatsapp">
              {Object.entries(t.leads.channel).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </Select>
            <Field label={t.leads.ref} name="ref" autoComplete="off" />
            <Field label={t.leads.value} name="value" type="number" min="0" step="0.01" />
            <div className="sm:col-span-2 lg:col-span-3">
              <TextArea label={t.common.notes} name="notes" rows={2} />
            </div>
            <div className="self-end">
              <Button type="submit" disabled={create.isPending}>{t.leads.submit}</Button>
            </div>
          </form>
          <div className="mt-2"><ErrorText error={create.error} /></div>
        </Card>

        <Card>
          <ErrorText error={q.error ?? update.error} />
          {q.isPending ? (
            <Loading />
          ) : (q.data ?? []).length === 0 ? (
            <Empty>{t.leads.none}</Empty>
          ) : (
            <Table head={t.leads.head}>
              {q.data!.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{fmtDate(l.createdAt)}</td>
                  <td>
                    {l.contact}
                    {l.notes && <p className="text-xs text-muted">{l.notes}</p>}
                  </td>
                  <td>{t.leads.channel[l.channel]}</td>
                  <td>
                    {l.piece ? (
                      <Link to={`/trabajos/${l.piece.jobId}`} className="text-accent underline">
                        {l.piece.network ? (t.network[l.piece.network] ?? l.piece.network) : t.leads.piece}, {l.piece.workflowId} v{l.piece.workflowVersion}
                      </Link>
                    ) : l.ref ? (
                      <span className="font-mono text-xs">{t.leads.noPiece(l.ref)}</span>
                    ) : (
                      <span className="text-muted">{t.leads.noRef}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap font-mono">{l.valueUsd === null ? '-' : fmtUsd(l.valueUsd)}</td>
                  <td>
                    <label className="sr-only" htmlFor={`lead-${l.id}`}>{t.leads.statusOf(l.contact ?? '')}</label>
                    <select
                      id={`lead-${l.id}`}
                      className="rounded-md border border-line bg-bg px-2 py-1 text-sm"
                      value={l.status}
                      disabled={update.isPending}
                      onChange={(e) => update.mutate({ id: l.id, status: e.target.value as LeadStatus })}
                    >
                      {Object.entries(t.leads.status).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
    </Page>
  )
}
