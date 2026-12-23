// Public invitation page: shows the company, then accepts it (logged-in member) or creates the account.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { api, getToken, setToken } from '../api/client.ts'
import { formValues } from '../format.ts'
import { useMe } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { Button, Card, ErrorText, Field, LangSwitch, Loading } from '../ui.tsx'

export default function Invite() {
  const { token = '' } = useParams()
  const { t } = useT()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const info = useQuery({ queryKey: ['invite', token], queryFn: () => api.invite(token) })
  const me = useMe()
  const joined = {
    onSuccess: (r: { token: string }) => {
      setToken(r.token)
      qc.clear() // the session changed: nothing cached belongs to it
      navigate('/presencia/plan')
    },
  }
  const accept = useMutation({ mutationFn: () => api.acceptInvite(token), ...joined })
  const signup = useMutation({ mutationFn: (b: Record<string, string>) => api.signupInvite(token, { email: b.email!, password: b.password! }), ...joined })
  const loggedIn = !!getToken()
  const role = info.data?.role === 'owner' ? t.dashboard.owner : t.dashboard.editor
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <div className="mb-6 flex items-center gap-3">
        <img src="/iapuru-symbol-on-dark.svg" alt="" className="h-10 w-10" />
        <h1 className="text-xl font-semibold">Iapuru</h1>
        <div className="ml-auto"><LangSwitch /></div>
      </div>
      <Card className="space-y-4">
        {info.isPending || (loggedIn && me.isPending) ? (
          <Loading />
        ) : !info.data?.valid ? (
          <p role="alert" className="text-sm">{t.invite.invalid}</p>
        ) : (
          <>
            <h2 className="text-lg font-semibold">{t.invite.title(info.data.company.name, role.toLowerCase())}</h2>
            {loggedIn && me.data ? (
              me.data.user.role === 'member' ? (
                <Button disabled={accept.isPending} onClick={() => accept.mutate()}>{t.invite.accept}</Button>
              ) : (
                <p className="text-sm text-muted">{t.invite.needMember}</p>
              )
            ) : (
              <>
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault()
                    signup.mutate(formValues(e.currentTarget))
                  }}
                >
                  <p className="text-sm text-muted">{t.invite.signup}</p>
                  <Field label={t.login.email} name="email" type="email" required autoComplete="username" />
                  <Field label={t.login.password} name="password" type="password" required minLength={10} autoComplete="new-password" hint={t.invite.passwordHint} />
                  <Button type="submit" className="w-full" disabled={signup.isPending}>{t.invite.create}</Button>
                </form>
                <Link to={`/login?next=${encodeURIComponent(`/invitacion/${token}`)}`} className="block text-sm text-muted underline hover:text-ink">{t.invite.haveAccount}</Link>
              </>
            )}
            <ErrorText error={accept.error ?? signup.error} />
          </>
        )}
      </Card>
    </main>
  )
}
