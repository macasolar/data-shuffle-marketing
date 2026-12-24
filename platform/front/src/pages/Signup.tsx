import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, Navigate, useNavigate } from 'react-router'
import { getToken } from '../api/client.ts'
import { formValues } from '../format.ts'
import { signup } from '../hooks.ts'
import { useT } from '../i18n.tsx'
import { siteUrl } from '../site.ts'
import { Button, Card, ErrorText, Field, LangSwitch } from '../ui.tsx'
import SignInButtons from './SignInButtons.tsx'

type L = { es: string; en: string }
const copy = {
  title: { es: 'Crea tu cuenta gratis', en: 'Create your free account' } as L,
  email: { es: 'Correo', en: 'Email' } as L,
  password: { es: 'Contraseña', en: 'Password' } as L,
  rule: { es: 'Mínimo 10 caracteres.', en: 'At least 10 characters.' } as L,
  human: { es: 'Soy una persona, no un robot', en: "I'm a person, not a robot" } as L,
  submit: { es: 'Crear cuenta', en: 'Create account' } as L,
  have: { es: '¿Ya tienes cuenta?', en: 'Already have an account?' } as L,
  // TODO: store the acceptance (date and document version) when the terms are final.
  acceptPre: { es: 'Al crear tu cuenta aceptas los', en: 'By creating your account you accept the' } as L,
  acceptAnd: { es: 'y la', en: 'and the' } as L,
  haveLink: { es: 'Entrar', en: 'Sign in' } as L,
  terms: { es: 'Términos de uso', en: 'Terms of use' } as L,
  privacy: { es: 'Política de privacidad', en: 'Privacy policy' } as L,
}

export default function Signup() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { lang } = useT()
  const m = useMutation({
    mutationFn: ({ email, password, human, website }: Record<string, string>) => signup(email!, password!, human === 'on', website ?? ''),
    onSuccess: () => {
      qc.clear()
      navigate('/presence')
    },
  })
  if (getToken() && !m.isPending && !m.isSuccess) return <Navigate to="/presence" replace />
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <div className="mb-6 flex items-center gap-3">
        <img src="/iapuru-symbol-on-dark.svg" alt="" className="h-10 w-10" />
        <h1 className="text-2xl font-semibold">{copy.title[lang]}</h1>
        <div className="ml-auto">
          <LangSwitch />
        </div>
      </div>
      <Card className="space-y-4">
        <SignInButtons next={null} />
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
          <a href={siteUrl('terms', lang)} target="_blank" rel="noreferrer" className="text-accent underline">{copy.terms[lang]}</a>{' '}
          {copy.acceptAnd[lang]}{' '}
          <a href={siteUrl('privacy', lang)} target="_blank" rel="noreferrer" className="text-accent underline">{copy.privacy[lang]}</a>.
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
