import type * as T from './types.ts'

const TOKEN_KEY = 'dsm.token'

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t: string | null) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))

export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Calls the backend under /api; throws ApiError with the backend's {error: {code, message}}. */
export async function request<R>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<R> {
  const token = getToken()
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      ...(opts.body !== undefined && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  })
  if (res.status === 401 && token) {
    // Expired or revoked session: start over at login.
    setToken(null)
    window.location.assign('/login')
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as Partial<T.ApiErrorBody> | null
    throw new ApiError(res.status, data?.error?.code ?? 'http_error', data?.error?.message ?? `Error ${res.status}`)
  }
  if (res.status === 204) return undefined as R
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as R
}

/** Query string from the defined, non-empty values only. */
export function qs(params: Record<string, string | number | undefined | null>) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v))
  const s = p.toString()
  return s ? `?${s}` : ''
}

const e = encodeURIComponent
const post = <R>(path: string, body: unknown = {}) => request<R>(path, { method: 'POST', body })

/** One function per route of the API table in docs/PLATFORM-BUILD.md. */
export const api = {
  login: (body: { email: string; password: string }) => post<T.LoginResponse>('/auth/login', body),
  me: () => request<T.Me>('/me'),
  health: () => request<unknown>('/health'),

  tenants: () => request<T.Tenant[]>('/tenants'),
  createTenant: (body: T.CreateTenantBody) => post<T.Tenant>('/tenants', body),
  updateTenant: (id: T.Id, body: T.UpdateTenantBody) => request<T.Tenant>(`/tenants/${e(id)}`, { method: 'PATCH', body }),
  tenantUsers: (tenantId: T.Id) => request<T.User[]>(`/tenants/${e(tenantId)}/users`),
  createTenantUser: (tenantId: T.Id, body: T.CreateUserBody) => post<T.User>(`/tenants/${e(tenantId)}/users`, body),

  workflows: (tenantId?: T.Id) => request<T.WorkflowSummary[]>(`/workflows${qs({ tenantId })}`),
  workflowVersion: (id: string, v: number) => request<T.WorkflowVersionDetail>(`/workflows/${e(id)}/versions/${v}`),
  workflowStats: (id: string, tenantId?: T.Id) => request<T.WorkflowStats>(`/workflows/${e(id)}/stats${qs({ tenantId })}`),
  setTenantWorkflow: (tenantId: T.Id, wf: string, body: T.SetTenantWorkflowBody) =>
    request<unknown>(`/tenants/${e(tenantId)}/workflows/${e(wf)}`, { method: 'PUT', body }),

  createJob: (body: T.CreateJobBody) => post<T.Job>('/jobs', body),
  jobs: (q: { tenantId?: T.Id; status?: T.JobStatus | '' } = {}) => request<T.Job[]>(`/jobs${qs(q)}`),
  job: (id: T.Id) => request<T.JobDetail>(`/jobs/${e(id)}`),
  decide: (jobId: T.Id, stepId: string, body: T.DecisionBody) => post<unknown>(`/jobs/${e(jobId)}/steps/${e(stepId)}/decision`, body),
  retryJob: (id: T.Id) => post<unknown>(`/jobs/${e(id)}/retry`),
  cancelJob: (id: T.Id) => post<unknown>(`/jobs/${e(id)}/cancel`),

  live: () => request<T.LiveResponse>('/live'),
  costs: (q: { tenantId?: T.Id; from?: string; to?: string; groupBy: T.CostGroupBy }) => request<T.CostsResponse>(`/costs${qs(q)}`),

  // One OAuth per scope: read for metrics, write only for scheduling (the back keeps two tokens).
  connectMetricool: (tenantId: T.Id, scope: 'read' | 'write') =>
    post<{ authorizeUrl: string }>(`/tenants/${e(tenantId)}/connections/metricool`, { scope }),
  // GET /connections/metricool/callback is called by Metricool's redirect, not by the portal.

  kbProposals: (q: { tenantId?: T.Id; status?: T.KbProposalStatus | '' } = {}) => request<T.KbProposal[]>(`/kb/proposals${qs(q)}`),
  decideKbProposal: (id: T.Id, body: T.KbDecisionBody) => post<unknown>(`/kb/proposals/${e(id)}/decision`, body),

  leads: (tenantId?: T.Id) => request<T.Lead[]>(`/leads${qs({ tenantId })}`),
  createLead: (body: T.CreateLeadBody) => post<T.Lead>('/leads', body),
  updateLead: (id: T.Id, body: T.UpdateLeadBody) => request<T.Lead>(`/leads/${e(id)}`, { method: 'PATCH', body }),
  results: (q: { tenantId?: T.Id; from?: string; to?: string }) => request<T.ResultsResponse>(`/results${qs(q)}`),

  pause: (body: T.PauseBody) => post<unknown>('/admin/pause', body),
}
