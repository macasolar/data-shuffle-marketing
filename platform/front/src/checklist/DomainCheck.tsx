// "Check a domain" box under a domain field: asks the registry through the API; never says "available", only "looks free".
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client.ts'
import { useT } from '../i18n.tsx'
import { Button, ErrorText } from '../ui.tsx'

export function DomainCheck() {
  const { t } = useT()
  const [name, setName] = useState('')
  const check = useMutation({ mutationFn: (n: string) => api.domainCheck(n) })
  const r = check.data
  const run = () => name.trim() && check.mutate(name.trim().toLowerCase())
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-line bg-bg p-3 text-sm">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1">
          <span className="text-xs text-muted">{t.domain.label}</span>
          <input
            className="mt-1 w-full rounded-md border border-line bg-surface px-2 py-1.5"
            value={name}
            maxLength={253}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); run() } }}
          />
        </label>
        <Button type="button" variant="secondary" disabled={check.isPending || !name.trim()} onClick={run}>{check.isPending ? t.domain.checking : t.domain.check}</Button>
      </div>
      {check.error && (check.error as { code?: string }).code === 'bad_domain' ? <p className="text-red-300">{t.domain.badName}</p> : <ErrorText error={check.error} />}
      {r && (
        <div role="status">
          <p><strong>{r.name}</strong>: {t.domain.statuses[r.status] ?? r.status}</p>
          {r.registrar && <p className="text-xs text-muted">{t.domain.registrar(r.registrar)}</p>}
          {r.expires && <p className="text-xs text-muted">{t.domain.expires(r.expires.slice(0, 10))}</p>}
          <p className="mt-1 text-xs text-muted">{t.domain.note}</p>
        </div>
      )}
    </div>
  )
}
