import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { formValues } from '../format.ts'
import { login } from '../hooks.ts'
import { safeNext } from '../logic.ts'
import { useT } from '../i18n.tsx'
import { siteUrl } from '../site.ts'
import { Button, Card, ErrorText, Field, LangSwitch } from '../ui.tsx'

export default function Login() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { t, lang } = useT()
  const m = useMutation({
    mutationFn: ({ email, password }: Record<string, string>) => login(email!, password!),
    onSuccess: () => {
      qc.clear() // drop data cached for any previous session
      navigate(safeNext(params.get('next')))
    },
  })
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <div className="mb-6 flex items-center gap-3">
        <img src="/iapuru-symbol-on-dark.svg" alt="" className="h-10 w-10" />
        <div>
          <h1 className="text-2xl font-semibold">Iapuru</h1>
          <p className="text-sm text-muted">{t.login.tagline}</p>
          <p className="text-xs text-muted">v{import.meta.env.VITE_APP_VERSION}</p>
        </div>
        <div className="ml-auto">
          <LangSwitch />
        </div>
      </div>
      <Card>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            m.mutate(formValues(e.currentTarget))
          }}
        >
          <Field label={t.login.email} name="email" type="email" required autoComplete="username" />
          <Field label={t.login.password} name="password" type="password" required autoComplete="current-password" />
          <ErrorText error={m.error} />
          <Button type="submit" className="w-full" disabled={m.isPending}>
            {t.login.submit}
          </Button>
        </form>
      </Card>
      <p className="mt-4 text-center text-sm text-muted">
        {t.login.noAccount}{' '}
        <Link to="/registro" className="text-accent underline">
          {t.login.createFree}
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-muted">
        <a href={siteUrl('home', lang)} className="underline hover:text-ink">{t.login.about}</a>
      </p>
    </main>
  )
}
