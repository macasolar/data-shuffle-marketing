// "Empresa y equipo": the company's API keys and webhooks.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client.ts'
import { fmtDate, formValues } from '../format.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Field, Loading, Status, Table } from '../ui.tsx'
import { Copy } from './AccountPlan.tsx'

export function CompanyKeys({ companyId }: { companyId: string }) {
  const { t } = useT()
  const qc = useQueryClient()
  const plan = useQuery({ queryKey: ['my-plan'], queryFn: api.myPlan })
  const noApi = !!plan.data && !plan.data.limits.api
  const keys = useQuery({ queryKey: ['api-keys', companyId], queryFn: () => api.apiKeys(companyId), enabled: !!plan.data && !noApi })
  const [secret, setSecret] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['api-keys', companyId] })
  const create = useMutation({ mutationFn: (b: { name: string; write: boolean }) => api.createApiKey(companyId, b), onSuccess: (r) => { setSecret(r.secret); void refresh() } })
  const revoke = useMutation({ mutationFn: (id: string) => api.revokeApiKey(companyId, id), onSuccess: () => { setConfirm(null); void refresh() } })
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{t.keys.sectionTitle}</h2>
      <p className="text-sm text-muted">{t.keys.sectionHelp}</p>
      <ErrorText error={plan.error} />
      {plan.isPending ? (
        <Loading />
      ) : noApi ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm">{t.keys.upsell}</p>
          <Link to="/presencia/cuenta" className="text-sm text-accent underline">{t.plan.seePlans}</Link>
        </div>
      ) : (
        <>
          {secret && (
            <div role="status" className="space-y-2 rounded-lg border border-accent bg-accent/10 p-4">
              <p className="font-medium">{t.keys.secretTitle}</p>
              <p className="text-sm">{t.keys.secretWarn}</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-bg px-2 py-1 font-mono text-sm">{secret}</code>
                <Copy text={secret} />
              </div>
              <Button onClick={() => setSecret(null)}>{t.keys.done}</Button>
            </div>
          )}
          <ErrorText error={keys.error || revoke.error} />
          {keys.isPending ? (
            <Loading />
          ) : (keys.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">{t.keys.empty}</p>
          ) : (
            <Table head={t.keys.head}>
              {keys.data!.map((k) => (
                <tr key={k.id}>
                  <td>{k.name}</td>
                  <td className="font-mono">{k.prefix}...</td>
                  <td>{k.scopes.includes('write') ? t.keys.readWrite : t.keys.read}</td>
                  <td>{k.createdBy?.email ?? '-'}</td>
                  <td>{k.lastUsedAt ? fmtDate(k.lastUsedAt) : t.keys.never}</td>
                  <td>{fmtDate(k.createdAt)}</td>
                  <td className="whitespace-nowrap">
                    {k.revokedAt ? (
                      <Status value="rejected" label={t.keys.revoked} />
                    ) : confirm === k.id ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-xs">{t.keys.revokeAsk}</span>
                        <Button variant="danger" disabled={revoke.isPending} onClick={() => revoke.mutate(k.id)}>{t.keys.revokeYes}</Button>
                        <Button variant="secondary" onClick={() => setConfirm(null)}>{t.keys.cancel}</Button>
                      </span>
                    ) : (
                      <Button variant="danger" aria-label={`${t.keys.revoke} ${k.name}`} onClick={() => setConfirm(k.id)}>{t.keys.revoke}</Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <form
            className="space-y-3 border-t border-line pt-3"
            onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const write = new FormData(form).get('write') === 'on'
              create.mutate({ name: formValues(form).name!, write }, { onSuccess: () => form.reset() })
            }}
          >
            <Field label={t.keys.name} name="name" required maxLength={80} autoComplete="off" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="write" />{t.keys.allowWrite}</label>
            <p className="text-xs text-muted">{t.keys.writeHelp}</p>
            <ErrorText error={create.error} />
            <Button type="submit" disabled={create.isPending}>{t.keys.create}</Button>
          </form>
        </>
      )}
    </Card>
  )
}

const WEBHOOK_EVENTS = ['task.updated', 'plan.ready', 'job.finished']

export function CompanyWebhooks({ companyId }: { companyId: string }) {
  const { t } = useT()
  const qc = useQueryClient()
  const plan = useQuery({ queryKey: ['my-plan'], queryFn: api.myPlan })
  const noApi = !!plan.data && !plan.data.limits.api
  const hooks = useQuery({ queryKey: ['webhooks', companyId], queryFn: () => api.webhooks(companyId), enabled: !!plan.data && !noApi })
  const [secret, setSecret] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [sentId, setSentId] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: ['webhooks', companyId] })
  const create = useMutation({ mutationFn: (b: { url: string; events: string[] }) => api.createWebhook(companyId, b), onSuccess: (r) => { setSecret(r.secret); void refresh() } })
  const remove = useMutation({ mutationFn: (id: string) => api.deleteWebhook(companyId, id), onSuccess: () => { setConfirm(null); void refresh() } })
  const test = useMutation({ mutationFn: (id: string) => api.testWebhook(companyId, id), onSuccess: (_r, id) => { setSentId(id); void refresh() } })
  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{t.webhooks.title}</h2>
      <p className="text-sm text-muted">{t.webhooks.help}</p>
      <ErrorText error={plan.error} />
      {plan.isPending ? (
        <Loading />
      ) : noApi ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm">{t.webhooks.upsell}</p>
          <Link to="/presencia/cuenta" className="text-sm text-accent underline">{t.plan.seePlans}</Link>
        </div>
      ) : (
        <>
          {secret && (
            <div role="status" className="space-y-2 rounded-lg border border-accent bg-accent/10 p-4">
              <p className="font-medium">{t.webhooks.secretTitle}</p>
              <p className="text-sm">{t.webhooks.secretWarn}</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-bg px-2 py-1 font-mono text-sm">{secret}</code>
                <Copy text={secret} />
              </div>
              <p className="text-xs text-muted">{t.webhooks.signature}</p>
              <Button onClick={() => setSecret(null)}>{t.webhooks.done}</Button>
            </div>
          )}
          <ErrorText error={hooks.error || remove.error || test.error} />
          {hooks.isPending ? (
            <Loading />
          ) : (hooks.data ?? []).length === 0 ? (
            <p className="text-sm text-muted">{t.webhooks.empty}</p>
          ) : (
            <Table head={t.webhooks.head}>
              {hooks.data!.map((h) => (
                <tr key={h.id} className="align-top">
                  <td className="break-all font-mono">{h.url}</td>
                  <td>{h.events.map((ev) => t.webhooks.events[ev] ?? ev).join(', ')}</td>
                  <td>
                    <div>{h.disabledAt ? <Status value="rejected" label={t.webhooks.disabled} /> : t.webhooks.active}</div>
                    {h.lastStatus !== null && <div className="text-xs text-muted">{t.webhooks.lastStatus(h.lastStatus)}</div>}
                    {h.lastDeliveryAt && <div className="text-xs text-muted">{t.webhooks.lastDelivery(fmtDate(h.lastDeliveryAt))}</div>}
                    {h.failures > 0 && <div className="text-xs text-muted">{t.webhooks.failures(h.failures)}</div>}
                  </td>
                  <td className="whitespace-nowrap">
                    {confirm === h.id ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-xs">{t.webhooks.removeAsk}</span>
                        <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate(h.id)}>{t.webhooks.removeYes}</Button>
                        <Button variant="secondary" onClick={() => setConfirm(null)}>{t.webhooks.cancel}</Button>
                      </span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <Button variant="secondary" disabled={test.isPending} aria-label={`${t.webhooks.test} ${h.url}`} onClick={() => { setSentId(null); test.mutate(h.id) }}>{t.webhooks.test}</Button>
                        {sentId === h.id && <span role="status" className="text-xs">{t.webhooks.sent}</span>}
                        <Button variant="danger" aria-label={`${t.webhooks.remove} ${h.url}`} onClick={() => setConfirm(h.id)}>{t.webhooks.remove}</Button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
          <form
            className="space-y-3 border-t border-line pt-3"
            onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const url = formValues(form).url!.trim()
              const events = new FormData(form).getAll('event').map(String)
              if (!url.startsWith('https://')) return setFormError(t.webhooks.httpsOnly)
              if (events.length === 0) return setFormError(t.webhooks.noEvents)
              setFormError(null)
              create.mutate({ url, events }, { onSuccess: () => form.reset() })
            }}
          >
            <Field label={t.webhooks.url} name="url" required maxLength={500} autoComplete="off" />
            <fieldset className="space-y-1">
              <legend className="text-sm">{t.webhooks.eventsLabel}</legend>
              {WEBHOOK_EVENTS.map((ev) => (
                <label key={ev} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="event" value={ev} defaultChecked={ev === 'task.updated'} />{t.webhooks.events[ev]}
                </label>
              ))}
            </fieldset>
            {formError && <p role="alert" className="text-sm text-red-300">{formError}</p>}
            <ErrorText error={create.error} />
            <Button type="submit" disabled={create.isPending}>{t.webhooks.create}</Button>
          </form>
        </>
      )}
    </Card>
  )
}
