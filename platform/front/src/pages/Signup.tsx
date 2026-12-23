import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate } from 'react-router'
import { getToken } from '../api/client.ts'
import { formValues } from '../format.ts'
import { signup } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { legal, signup as copy } from '../landing/content.ts'
import { Button, Card, ErrorText, Field, LangSwitch } from '../ui.tsx'

export default function Signup() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { lang } = useT()
  const m = useMutation({
    mutationFn: ({ email, password, human, website }: Record<string, string>) => signup(email!, password!, human === 'on', website ?? ''),
    onSuccess: () => {
      qc.clear()
      navigate('/presencia')
    },
  })
  if (getToken() && !m.isPending && !m.isSuccess) return <Navigate to="/presencia" replace />
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <div className="mb-6 flex items-center gap-3">
        <img src="/iapuru-symbol-on-dark.svg" alt="" className="h-10 w-10" />
        <h1 className="text-2xl font-semibold">{copy.title[lang]}</h1>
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
          <Field label={copy.email[lang]} name="email" type="email" required autoComplete="username" />
          <Field label={copy.password[lang]} name="password" type="password" required minLength={10} autoComplete="new-password" hint={copy.rule[lang]} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="human" required className="h-4 w-4 accent-[var(--color-accent)]" />
            {copy.human[lang]}
          </label>
          {/* Honeypot: off-screen and skipped by keyboard and screen readers; bots that fill every field get refused. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </div>
          <ErrorText error={m.error} />
          <Button type="submit" className="w-full" disabled={m.isPending}>
            {copy.submit[lang]}
          </Button>
        </form>
        {/* TODO: store the acceptance (date and document version) once the terms are final. */}
        <p className="mt-4 text-xs text-muted">
          {copy.acceptPre[lang]}{' '}
          <Link to="/terminos" className="text-accent underline">{legal.terms[lang]}</Link>{' '}
          {copy.acceptAnd[lang]}{' '}
          <Link to="/privacidad" className="text-accent underline">{legal.privacy[lang]}</Link>.
        </p>
      </Card>
      <p className="mt-4 text-center text-sm text-muted">
        {copy.have[lang]}{' '}
        <Link to="/login" className="text-accent underline">
          {copy.haveLink[lang]}
        </Link>
      </p>
    </main>
  )
}
