// Where an AI assistant's sign-in lands (/api/oauth/authorize redirects here): log in, pick the companies, allow.
import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { api, getToken } from '../api/client.ts'
import { useMe } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, LangSwitch, Loading } from '../ui.tsx'

export default function OAuthConsent() {
  const [params] = useSearchParams()
  const { t } = useT()
  const navigate = useNavigate()
  const loggedIn = !!getToken()
  const me = useMe()
  const plan = useQuery({ queryKey: ['my-plan'], queryFn: api.myPlan, enabled: loggedIn })
  const companies = useQuery({ queryKey: ['companies'], queryFn: api.companies, enabled: loggedIn })
  const [some, setSome] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [pickError, setPickError] = useState(false)
  const approve = useMutation({ mutationFn: api.oauthApprove, onSuccess: (r) => window.location.assign(r.redirectUrl) })

  if (!loggedIn) return <Navigate to={`/login?next=${encodeURIComponent(`/conectar?${params}`)}`} replace />
  const clientId = params.get('client_id')
  const redirectUri = params.get('redirect_uri')
  const challenge = params.get('code_challenge')
  const app = params.get('app') || 'Asistente de IA'
  let host = ''
  try {
    host = redirectUri ? new URL(redirectUri).host : ''
  } catch { /* shown as invalid below */ }
  const ready = !me.isPending && !plan.isPending
  const mcp = plan.data && (plan.data.unlimited || plan.data.limits.mcp)
  const state = params.get('state')

  let body
  if (!clientId || !redirectUri || !challenge || !host) body = <p role="alert" className="text-sm">{t.oauth.invalid}</p>
  else if (!ready) body = <Loading />
  else if (me.data && me.data.user.role !== 'member' && me.data.user.role !== 'platform_admin') body = <p className="text-sm">{t.oauth.needMember}</p>
  else if (!mcp) {
    body = (
      <>
        <p className="text-sm">{t.oauth.needPlan}</p>
        <Link to="/presencia/cuenta" className="text-sm text-accent underline">{t.oauth.seePlans}</Link>
      </>
    )
  } else {
    body = (
      <>
        <h2 className="text-lg font-semibold">{t.oauth.title(app)}</h2>
        <p className="text-sm">{t.oauth.readOnly}</p>
        <fieldset className="space-y-1 text-sm">
          <legend className="text-muted">{t.oauth.which}</legend>
          <label className="flex items-center gap-2"><input type="radio" name="reach" checked={!some} onChange={() => setSome(false)} />{t.keys.allCompanies}</label>
          <label className="flex items-center gap-2"><input type="radio" name="reach" checked={some} onChange={() => setSome(true)} />{t.keys.someCompanies}</label>
          {some && (
            <div className="ml-6 flex flex-wrap gap-x-4 gap-y-1">
              {(companies.data ?? []).map((c) => (
                <label key={c.id} className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))} />
                  {c.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
        <p className="text-xs text-muted">{t.oauth.host(host)}</p>
        <ErrorText error={pickError && new Error(t.oauth.pickOne)} />
        <ErrorText error={approve.error} />
        <div className="flex gap-2">
          <Button
            disabled={approve.isPending}
            onClick={() => {
              setPickError(some && picked.length === 0)
              if (some && picked.length === 0) return
              approve.mutate({ client_id: clientId, redirect_uri: redirectUri, code_challenge: challenge, ...(state !== null && { state }), ...(some && { companyIds: picked }) })
            }}
          >
            {t.oauth.approve}
          </Button>
          {/* Not a redirect back to the app: the redirect_uri of an unchecked link must never be followed. */}
          <Button variant="secondary" onClick={() => navigate('/presencia')}>{t.oauth.cancel}</Button>
        </div>
      </>
    )
  }
  return (
    <main className="mx-auto mt-24 max-w-md px-4">
      <div className="mb-6 flex items-center gap-3">
        <img src="/logo.svg" alt="" className="h-10 w-10" />
        <h1 className="text-xl font-semibold">Data-Shuffle</h1>
        <div className="ml-auto"><LangSwitch /></div>
      </div>
      <Card className="space-y-4">{body}</Card>
    </main>
  )
}
