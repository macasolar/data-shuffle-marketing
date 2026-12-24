import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router'
import { api, getToken, setToken } from './api/client.ts'
import { siteUrl } from './site.ts'
import type { Id, Me, Role, Tenant } from './api/types.ts'

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: api.me, enabled: !!getToken() })

export async function login(email: string, password: string) {
  const res = await api.login({ email, password })
  setToken(res.token)
  return res.user
}

export async function signup(email: string, password: string, human: boolean, website = '') {
  const res = await api.signup({ email, password, human, website })
  setToken(res.token)
  return res.user
}

export function useLogout() {
  const qc = useQueryClient()
  return () => {
    setToken(null)
    localStorage.removeItem(TENANT_KEY)
    qc.clear()
    window.location.assign(siteUrl())
  }
}

/** A mutation that refreshes every query on success (a decision changes the job, the lists and the costs). */
export function useAction<A>(fn: (arg: A) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries() })
}

export const TENANT_KEY = 'dsm.tenant'

/** What Layout gives every page: the session, and the tenant in scope ('' = all tenants, platform admin only). */
export type Current = { me: Me; tenantId: Id | ''; tenantName: string; tenant: Tenant | null; selectTenant: (id: string) => void }
export const useCurrent = () => useOutletContext<Current>()

export const isPlatformAdmin = (role: Role) => role === 'platform_admin'
export const isAdmin = (role: Role) => role === 'platform_admin' || role === 'tenant_admin'

/** A member's session is scoped to one company: switching or creating one swaps the token and reloads every query. */
export function useCompanyToken() {
  const qc = useQueryClient()
  return async (token: string) => {
    setToken(token)
    await qc.resetQueries()
  }
}

/** Makes a company the current one: a member swaps the token, the platform admin picks it in the tenant selector. */
export function useEnterCompany() {
  const { me, selectTenant } = useCurrent()
  const applyToken = useCompanyToken()
  return async (id: string) => {
    if (isPlatformAdmin(me.user.role)) selectTenant(id)
    else await applyToken((await api.switchCompany(id)).token)
  }
}
