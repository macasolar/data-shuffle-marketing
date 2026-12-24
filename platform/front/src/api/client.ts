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

/** Calls the backend under /api; throws ApiError with the backend's {error: {code, message}}. A Blob body is sent raw, with its own type. */
export async function request<R>(path: string, opts: { method?: string; body?: unknown; blob?: boolean } = {}): Promise<R> {
  const token = getToken()
  const raw = opts.body instanceof Blob
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? 'GET',
    headers: {
      ...(opts.body !== undefined && { 'content-type': raw ? (opts.body as Blob).type || 'application/octet-stream' : 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: opts.body === undefined ? undefined : raw ? (opts.body as Blob) : JSON.stringify(opts.body),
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
  if (opts.blob) return (await res.blob()) as R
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

/** Browsers often leave the type of these empty; the API needs it to accept the file and read its text. */
const DOC_TYPES: Record<string, string> = {
  md: 'text/markdown', txt: 'text/plain', csv: 'text/csv', pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', odp: 'application/vnd.oasis.opendocument.presentation',
}

/** One function per route of the API table in docs/PLATFORM-BUILD.md. */
export const api = {
  login: (body: { email: string; password: string }) => post<T.LoginResponse>('/auth/login', body),
  signup: (body: { email: string; password: string; human: boolean; website?: string }) => post<T.LoginResponse>('/auth/signup', body),
  me: () => request<T.Me>('/me'),
  signInProviders: () => request<{ providers: ('google' | 'microsoft')[] }>('/auth/providers'),
  exchangeSignIn: (code: string) => post<T.LoginResponse>('/auth/exchange', { code }),
  setPassword: (body: { current?: string; password: string }) => post<void>('/me/password', body),
  companies: () => request<T.CompanyProgress[]>('/companies'),
  createCompany: (name: string) => post<{ company: T.Company; token: string }>('/companies', { name }),
  usage: () => request<T.Usage>('/me/usage'),
  renameCompany: (id: T.Id, name: string) => request<T.Company>(`/companies/${e(id)}`, { method: 'PATCH', body: { name } }),
  deleteCompany: (id: T.Id) => request<void>(`/companies/${e(id)}`, { method: 'DELETE' }),
  team: (id: T.Id) => request<T.Team>(`/companies/${e(id)}/team`),
  createInvite: (id: T.Id, role: T.CompanyRole = 'editor') => post<{ id: T.Id; token: string; expiresAt: string }>(`/companies/${e(id)}/invites`, { role }),
  deleteInvite: (id: T.Id, inviteId: T.Id) => request<void>(`/companies/${e(id)}/invites/${e(inviteId)}`, { method: 'DELETE' }),
  removeMember: (id: T.Id, userId: T.Id) => request<void>(`/companies/${e(id)}/members/${e(userId)}`, { method: 'DELETE' }),
  invite: (token: string) => request<T.InviteInfo>(`/invites/${e(token)}`),
  acceptInvite: (token: string) => post<{ company: T.Company; token: string }>(`/invites/${e(token)}/accept`),
  signupInvite: (token: string, body: { email: string; password: string }) => post<{ company: T.Company; token: string }>(`/invites/${e(token)}/signup`, body),
  switchCompany: (id: T.Id) => post<{ token: string }>(`/companies/${e(id)}/switch`),
  members: () => request<T.Member[]>('/admin/members'),
  createMember: (body: { email: string; password: string }) => post<T.Member>('/admin/members', body),
  plans: () => request<T.Plan[]>('/plans'),
  myPlan: () => request<T.MyPlan>('/me/plan'),
  setMemberPlan: (id: T.Id, planId: string) => request<{ userId: T.Id; planId: string }>(`/admin/members/${e(id)}/plan`, { method: 'PUT', body: { planId } }),
  apiKeys: (companyId: T.Id) => request<T.ApiKey[]>(`/companies/${e(companyId)}/api-keys`),
  createApiKey: (companyId: T.Id, body: { name: string; write: boolean }) => post<{ key: T.ApiKey; secret: string }>(`/companies/${e(companyId)}/api-keys`, body),
  revokeApiKey: (companyId: T.Id, id: T.Id) => request<void>(`/companies/${e(companyId)}/api-keys/${e(id)}`, { method: 'DELETE' }),
  webhooks: (companyId: T.Id) => request<T.Webhook[]>(`/companies/${e(companyId)}/webhooks`),
  createWebhook: (companyId: T.Id, body: { url: string; events: string[] }) => post<{ webhook: T.Webhook; secret: string }>(`/companies/${e(companyId)}/webhooks`, body),
  deleteWebhook: (companyId: T.Id, id: T.Id) => request<void>(`/companies/${e(companyId)}/webhooks/${e(id)}`, { method: 'DELETE' }),
  testWebhook: (companyId: T.Id, id: T.Id) => post<void>(`/companies/${e(companyId)}/webhooks/${e(id)}/test`),
  apiChanges: (companyId: T.Id, before?: string, limit = 20, actor?: string) =>
    request<T.ApiChange[]>(`/companies/${e(companyId)}/changes?limit=${limit}${before ? `&before=${e(before)}` : ''}${actor ? `&actor=${e(actor)}` : ''}`),
  decisions: (companyId: T.Id) => request<T.Decision[]>(`/companies/${e(companyId)}/decisions`),
  addDecision: (companyId: T.Id, body: { title: string; body: string; status: T.DecisionStatus }) => post<T.Decision>(`/companies/${e(companyId)}/decisions`, body),
  updateDecision: (companyId: T.Id, id: T.Id, body: Partial<{ title: string; body: string; status: T.DecisionStatus }>) => request<T.Decision>(`/companies/${e(companyId)}/decisions/${e(id)}`, { method: 'PATCH', body }),
  deleteDecision: (companyId: T.Id, id: T.Id) => request<void>(`/companies/${e(companyId)}/decisions/${e(id)}`, { method: 'DELETE' }),
  domainCheck: (name: string) => request<T.DomainCheck>(`/checklist/domain-check?name=${e(name)}`),
  versions: (companyId: T.Id) => request<T.Version[]>(`/companies/${e(companyId)}/versions`),
  createVersion: (companyId: T.Id, name: string) => post<T.Version>(`/companies/${e(companyId)}/versions`, { name }),
  versionDiff: (companyId: T.Id, id: T.Id, to: string) => request<T.VersionDiff>(`/companies/${e(companyId)}/versions/${e(id)}/diff?to=${e(to)}`),
  restoreVersion: (companyId: T.Id, id: T.Id, section?: string) => post<{ changed: number }>(`/companies/${e(companyId)}/versions/${e(id)}/restore`, section ? { section } : {}),
  undoApiChange: (companyId: T.Id, id: T.Id) => post<void>(`/companies/${e(companyId)}/changes/${e(id)}/undo`),
  oauthApprove: (body: T.OAuthApproveBody) => post<{ redirectUrl: string; appName: string }>('/oauth/authorize/approve', body),
  oauthConnections: () => request<T.OAuthConnection[]>('/oauth/connections'),
  oauthDisconnect: (id: T.Id) => request<void>(`/oauth/connections/${e(id)}`, { method: 'DELETE' }),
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

  checklist: (tenantId: T.Id) => request<T.ChecklistResponse>(`/checklist${qs({ tenantId })}`),
  setChecklistContext: (tenantId: T.Id, context: string) => request<{ context: string }>('/checklist/context', { method: 'PUT', body: { tenantId, context } }),
  setChecklist: (itemId: string, body: T.SetChecklistBody) => request<T.ChecklistProgress>(`/checklist/${e(itemId)}`, { method: 'PUT', body }),
  uploadChecklistFile: (tenantId: T.Id, itemId: string, fieldId: string, file: File) =>
    request<T.ChecklistFile>(`/checklist/${e(itemId)}/files/${e(fieldId)}${qs({ tenantId, name: file.name })}`, {
      method: 'POST',
      body: file.type ? file : new Blob([file], { type: DOC_TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? '' }),
    }),
  /** The file bytes, fetched with the session token (an <img src> could not send it). */
  checklistFile: (id: T.Id) => request<Blob>(`/checklist/files/${e(id)}`, { blob: true }),
  deleteChecklistFile: (id: T.Id) => request<void>(`/checklist/files/${e(id)}`, { method: 'DELETE' }),
  scanSite: (tenantId: T.Id, url: string) => post<T.ScanResult>('/checklist/scan', { tenantId, url }),
  createPlan: (tenantId: T.Id, perfil: string, tareas: string) => post<T.Job>('/checklist/plan', { tenantId, perfil, tareas }),
  requestHelp: (tenantId: T.Id, itemId: string, note?: string) => post<void>('/checklist/help', { tenantId, itemId, note }),
  helpRequests: () => request<T.HelpRequest[]>('/admin/help-requests'),

  pause: (body: T.PauseBody) => post<unknown>('/admin/pause', body),
}
