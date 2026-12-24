// "Continue with Google / Microsoft": shown only for the providers the server has configured (GET /auth/providers).
import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client.ts'
import { useT } from '../i18n.tsx'

export default function SignInButtons({ next }: { next: string | null }) {
  const { t, lang } = useT()
  const q = useQuery({ queryKey: ['sign-in-providers'], queryFn: api.signInProviders, staleTime: Infinity })
  const providers = q.data?.providers ?? []
  if (!providers.length) return null
  const href = (p: string) => `/api/auth/${p}/start?${new URLSearchParams({ lang, ...(next && { next }) })}`
  return (
    <div className="space-y-2">
      {providers.map((p) => (
        <a key={p} href={href(p)} className="flex w-full items-center justify-center rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium hover:border-accent">
          {t.login[p]}
        </a>
      ))}
      <p className="pt-2 text-center text-xs text-muted">{t.login.or}</p>
    </div>
  )
}
