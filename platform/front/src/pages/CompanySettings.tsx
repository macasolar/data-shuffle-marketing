// "Empresa y equipo": rename, business profile, team and invites, and deleting the company.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api/client.ts'
import { fmtDate } from '../format.ts'
import { isPlatformAdmin, useCompanyToken, useCurrent } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { CompanyKeys, CompanyWebhooks } from './CompanyApi.tsx'
import { Button, Card, ErrorText, Field, Loading, Page, PickTenant } from '../ui.tsx'

export default function CompanySettings() {
  const { t } = useT()
  const { me, tenantId, tenantName, selectTenant } = useCurrent()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const applyToken = useCompanyToken()
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [typed, setTyped] = useState('')
  const admin = isPlatformAdmin(me.user.role)
  const team = useQuery({ queryKey: ['team', tenantId], queryFn: () => api.team(tenantId), enabled: !!tenantId })
  const refresh = () => qc.invalidateQueries({ queryKey: ['team', tenantId] })
  const owner = admin || team.data?.members.some((m) => m.userId === me.user.id && m.role === 'owner') === true
  const rename = useMutation({
    mutationFn: (name: string) => api.renameCompany(tenantId, name),
    onSuccess: () => qc.invalidateQueries(),
  })
  const invite = useMutation({
    mutationFn: () => api.createInvite(tenantId),
    onSuccess: (r) => {
      setCopied(false)
      setLink({ url: `${location.origin}/invitacion/${r.token}`, expiresAt: r.expiresAt })
      return refresh()
    },
  })
  const revoke = useMutation({ mutationFn: (id: string) => api.deleteInvite(tenantId, id), onSuccess: refresh })
  const remove = useMutation({
    mutationFn: (userId: string) => api.removeMember(tenantId, userId),
    onSuccess: async (_, userId) => {
      if (userId !== me.user.id) return refresh()
      await leave()
    },
  })
  const del = useMutation({ mutationFn: () => api.deleteCompany(tenantId), onSuccess: () => leave() })
  // The company is gone for this user: go to another one if there is one, else to the panel with none selected.
  async function leave() {
    const rest = ((await qc.fetchQuery({ queryKey: ['companies'], queryFn: api.companies, staleTime: 0 })) ?? []).filter((c) => c.id !== tenantId)
    if (admin) selectTenant('')
    else if (rest[0]) await applyToken((await api.switchCompany(rest[0].id)).token)
    await qc.invalidateQueries()
    navigate('/presencia')
  }
  if (!tenantId) return <Page title={t.company.title}><PickTenant /></Page>
  return (
    <Page title={t.company.title}>
      <div className="space-y-6">
        <Card>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              const name = new FormData(e.currentTarget).get('name')
              if (typeof name === 'string' && name.trim()) rename.mutate(name.trim())
            }}
          >
            <Field key={tenantName} label={t.company.name} name="name" defaultValue={tenantName} required minLength={2} maxLength={120} disabled={!owner} />
            {owner && <Button type="submit" disabled={rename.isPending}>{t.company.save}</Button>}
            {rename.isSuccess && <span className="text-sm text-muted">{t.company.saved}</span>}
          </form>
          <ErrorText error={rename.error} />
        </Card>
        <Card className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{t.company.profile}</h2>
            <p className="text-sm text-muted">{t.company.profileHelp}</p>
          </div>
          <Link to="/presencia/perfil" className="rounded-md border border-line px-3 py-1.5 text-sm hover:border-accent">{t.company.editProfile}</Link>
        </Card>
        <Card className="space-y-3">
          <h2 className="font-semibold">{t.company.team}</h2>
          {team.isPending ? <Loading /> : (
            <ul className="divide-y divide-line">
              {team.data?.members.map((m) => {
                const mine = m.userId === me.user.id
                return (
                  <li key={m.userId} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{m.email}{mine && t.company.you}</span>
                    <span className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent">{m.role === 'owner' ? t.dashboard.owner : t.dashboard.editor}</span>
                    {(owner || mine) && !(admin && mine) && (
                      <Button variant="secondary" disabled={remove.isPending} onClick={() => remove.mutate(m.userId)}>{mine ? t.company.leave : t.company.remove}</Button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          <ErrorText error={team.error ?? remove.error} />
        </Card>
        {owner && (
          <Card className="space-y-3">
            <h2 className="font-semibold">{t.company.invite}</h2>
            <p className="text-sm text-muted">{t.company.inviteHelp}</p>
            <Button disabled={invite.isPending} onClick={() => invite.mutate()}>{t.company.invite}</Button>
            <ErrorText error={invite.error ?? revoke.error} />
            {link && (
              <div className="space-y-1 rounded-md border border-line bg-bg p-3 text-sm">
                <p className="text-muted">{t.company.inviteLink}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <input readOnly aria-label={t.company.inviteLink} value={link.url} className="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1" onFocus={(e) => e.target.select()} />
                  <Button variant="secondary" onClick={() => navigator.clipboard?.writeText(link.url).then(() => setCopied(true))}>{copied ? t.company.copied : t.company.copy}</Button>
                </div>
                <p className="text-xs text-muted">{t.company.expires(fmtDate(link.expiresAt))}</p>
              </div>
            )}
            {(team.data?.invites.length ?? 0) > 0 && (
              <div>
                <h3 className="mb-1 text-sm text-muted">{t.company.pending}</h3>
                <ul className="divide-y divide-line">
                  {team.data?.invites.map((i) => (
                    <li key={i.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                      <span className="flex-1">{i.role === 'owner' ? t.dashboard.owner : t.dashboard.editor} · {t.company.expires(fmtDate(i.expiresAt))}</span>
                      <Button variant="secondary" disabled={revoke.isPending} onClick={() => revoke.mutate(i.id)}>{t.company.revoke}</Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        )}
        <CompanyKeys companyId={tenantId} />
        <Card className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{t.history.linkTitle}</h2>
            <p className="text-sm text-muted">{t.history.linkHelp}</p>
          </div>
          <Link to="/presencia/historial" className="rounded-md border border-line px-3 py-1.5 text-sm hover:border-accent">{t.history.open}</Link>
        </Card>
        <CompanyWebhooks companyId={tenantId} />
        {owner && (
          <Card className="space-y-3 border-red-400/40">
            <h2 className="font-semibold text-red-300">{t.company.danger}</h2>
            <p className="text-sm text-muted">{t.company.deleteHelp(tenantName)}</p>
            {confirming ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (typed === tenantName) del.mutate()
                }}
              >
                <Field label={t.company.typeName(tenantName)} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
                <div className="flex gap-2">
                  <Button type="submit" variant="danger" disabled={typed !== tenantName || del.isPending}>{t.company.deleteConfirm}</Button>
                  <Button variant="secondary" onClick={() => { setConfirming(false); setTyped('') }}>{t.layout.cancel}</Button>
                </div>
              </form>
            ) : (
              <Button variant="danger" onClick={() => setConfirming(true)}>{t.company.deleteStart}</Button>
            )}
            <ErrorText error={del.error} />
          </Card>
        )}
      </div>
    </Page>
  )
}
