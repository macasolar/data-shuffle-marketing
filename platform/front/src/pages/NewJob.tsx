import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import { defaultVersion } from '../format.ts'
import { useT } from '../i18n.tsx'
import { localize, localizeFields } from '../logic.ts'
import InputForm from '../components/InputForm.tsx'
import { useCurrent } from '../hooks.ts'
import { Card, Empty, ErrorText, Loading, Page, PickTenant, Select } from '../ui.tsx'

export default function NewJob() {
  const { tenantId } = useCurrent()
  const { t, lang } = useT()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const wfs = useQuery({ queryKey: ['workflows', tenantId], queryFn: () => api.workflows(tenantId), enabled: !!tenantId })
  const create = useMutation({ mutationFn: api.createJob, onSuccess: (job) => navigate(`/trabajos/${job.id}`) })

  if (!tenantId) return <Page title={t.nav.newJob}><PickTenant /></Page>
  const list = wfs.data ?? []
  const wf = list.find((w) => w.id === params.get('workflow')) ?? list[0]
  const version = Number(params.get('version')) || (wf ? defaultVersion(wf) : 0)
  const found = wf?.versions.find((x) => x.version === version)
  const v = found && wf && localize(found, wf.en, lang)

  return (
    <Page title={t.nav.newJob}>
      <ErrorText error={wfs.error} />
      {wfs.isPending ? (
        <Loading />
      ) : !wf ? (
        <Empty>{t.newJob.noWorkflows}</Empty>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="space-y-4 lg:col-span-1">
            <Select label={t.newJob.workflow} value={wf.id} onChange={(e) => setParams({ workflow: e.target.value })}>
              {list.map((w) => (
                <option key={w.id} value={w.id}>
                  {localize(w, w.en, lang).title}
                  {w.enabled ? '' : t.newJob.disabled}
                </option>
              ))}
            </Select>
            <Select label={t.newJob.version} value={version} onChange={(e) => setParams({ workflow: wf.id, version: e.target.value })}>
              {wf.versions.map((x) => (
                <option key={x.version} value={x.version}>
                  v{x.version}
                  {x.version === wf.activeVersion ? t.newJob.active : ''}
                  {x.released ? '' : t.newJob.draft}
                </option>
              ))}
            </Select>
            <p className="text-sm text-muted">{v?.description ?? localize(wf, wf.en, lang).description}</p>
          </Card>
          <Card className="lg:col-span-2">
            <h2 className="mb-3 text-lg font-semibold">{v?.title ?? localize(wf, wf.en, lang).title}</h2>
            {v && (
              <InputForm
                key={`${wf.id}@${version}`}
                fields={localizeFields(v.input.fields, wf.en, lang)}
                pending={create.isPending}
                onSubmit={(input) =>
                  create.mutate({ tenantId, workflowId: wf.id, ...(version !== wf.activeVersion && { version }), input })
                }
              />
            )}
            <div className="mt-3">
              <ErrorText error={create.error} />
            </div>
          </Card>
        </div>
      )}
    </Page>
  )
}
