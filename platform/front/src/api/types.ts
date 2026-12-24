// Shapes of the backend API. They mirror docs/PLATFORM-BUILD.md (API table,
// Database tables, Output schemas), written before the backend existed: the
// columns are camelCased, ids are strings, dates arrive as ISO strings and
// money as numbers in USD. Anything marked "assumed" is not in the spec and
// was aligned with back/src/routes at integration (2026-12-06); back/tests/contract.test.ts mirrors
// these shapes in zod and checks the real handlers against them. Change both together.

export type Id = string

/** member: an online presence user; owns companies and sees only the presence area. */
export type Role = 'platform_admin' | 'tenant_admin' | 'reviewer' | 'member'

export type User = {
  id: Id
  tenantId: Id | null // null for the platform admin
  email: string
  role: Role
  createdAt: string
}

export type Connection = {
  provider: 'metricool'
  scope: 'read' | 'write'
  expiresAt: string | null
}

export type Tenant = {
  id: Id
  slug: string
  name: string
  settings: Record<string, unknown>
  monthlyLimitUsd: number | null
  paused: boolean
  createdAt: string
  /** assumed: the spec has no route that reads connection state, so it rides on the tenant. */
  connections?: Connection[]
}

/** GET /me. assumed: the user plus its tenant (null for the platform admin). */
export type Me = { user: User; tenant: Tenant | null; companies?: Company[]; /** False for an account made with Google or Microsoft that never set a password. */ hasPassword?: boolean }

/** A member's company (a tenant, as the member sees it). */
export type Company = { id: Id; name: string; role?: CompanyRole }
export type CompanyRole = 'owner' | 'editor'
/** GET /admin/members. */
export type Member = User & { companies: Company[]; planId?: string }
export type PlanLimits = { maxCompanies: number | null; maxPeople: number | null; api: boolean; mcp: boolean; apiDailyRequests: number | null; ai?: boolean; historyDays?: number | null }
/** GET /plans (public). */
export type Plan = { id: string; name: string; priceUsd: number; limits: PlanLimits; sort: number }
/** GET /me/plan. */
export type MyPlan = {
  planId: string
  planName: string
  priceUsd: number
  status: string
  unlimited: boolean
  limits: PlanLimits
  usage: { companies: number; aiSpentUsd: number; aiLimitUsd: number | null }
}
export type ApiKeyScope = 'read' | 'write'
/** GET /companies/:id/api-keys item; the secret only exists in the POST answer. */
export type ApiKey = {
  id: Id
  name: string
  prefix: string
  scopes: ApiKeyScope[]
  createdBy: { id: Id; email: string } | null
  lastUsedAt: string | null
  createdAt: string
  revokedAt: string | null
  expiresAt: string | null
}
/** GET /companies/:id/webhooks item; the signing secret only exists in the POST answer. */
export type Webhook = { id: Id; url: string; events: string[]; createdAt: string; lastDeliveryAt: string | null; lastStatus: number | null; failures: number; disabledAt: string | null }
/** An app connected through OAuth (Claude, ChatGPT...); it reaches all the person's companies. */
export type OAuthConnection = { id: Id; name: string; scopes: ApiKeyScope[]; createdAt: string; lastUsedAt: string | null }
export type OAuthApproveBody = { client_id: string; redirect_uri: string; code_challenge: string; state?: string; write: boolean }
/** GET /companies/:id/changes item: one change made through the API, newest first. */
export type ApiChange = {
  id: Id
  at: string
  actor: { type: 'user' | 'key' | 'connection'; id: Id; label: string }
  taskId: string
  taskName: string
  fieldId: string | null
  fieldName: string | null
  kind: 'value' | 'status' | 'note' | 'file' | 'context' | 'decision'
  oldValue: string | null
  newValue: string | null
  undoneAt: string | null
}
export type DecisionStatus = 'decided' | 'proposed' | 'rejected'
/** GET /companies/:id/decisions item, newest first. */
export type Decision = { id: Id; at: string; title: string; body: string; status: DecisionStatus; createdBy: string; updatedAt: string }
/** GET /checklist/domain-check: never "available", only "looks free". */
export type DomainCheck = { name: string; status: 'looks_free' | 'registered' | 'unknown'; label: string; registrar: string | null; expires: string | null; note: string }
/** GET /companies: a member's companies with their task statuses and business profile. */
export type CompanyProgress = Company & { progress: { itemId: string; status: ChecklistStatus }[]; profile: Record<string, string>; helpRequests?: number }
/** GET /me/usage: this month's AI spend of the member across companies; limitUsd null = no cap. */
export type Usage = { spentUsd: number; limitUsd: number | null }
/** GET /companies/:id/team. */
export type Team = {
  members: { userId: Id; email: string; role: CompanyRole; createdAt: string }[]
  invites: { id: Id; role: CompanyRole; createdAt: string; expiresAt: string }[]
}
/** GET /invites/:token (public). */
export type InviteInfo = { company: { name: string }; role: CompanyRole; valid: boolean }
/** GET /admin/help-requests: a "Que lo haga Data-Shuffle" click. */
export type HelpRequest = { id: Id; itemId: string; note: string | null; createdAt: string; company: string; email: string | null }

export type LoginResponse = { token: string; user: User }

// ---------- Workflows ----------

export type FieldType = 'text' | 'textarea' | 'number' | 'select' | 'multiselect' | 'date' | 'url' | 'boolean'

export type InputField = {
  name: string
  label: string
  type: FieldType
  required?: boolean
  options?: (string | { value: string; label: string })[]
  /** assumed optional extras */
  help?: string
  default?: unknown
}

export type WorkflowVersionSummary = {
  version: number
  title: string
  description: string | null
  released: boolean // listed in workflows/LOCK.json
  input: { fields: InputField[] }
}

/** workflows/<id>/en.yaml: English display text for every version; the yaml Spanish is the fallback. */
export type WorkflowEn = {
  title: string
  description?: string
  fields?: Record<string, { label?: string; options?: Record<string, string> }>
}

/** One entry of GET /workflows?tenantId=. activeVersion and enabled come from dsm_tenant_workflows. */
export type WorkflowSummary = {
  id: string
  title: string
  description: string | null
  en?: WorkflowEn
  versions: WorkflowVersionSummary[]
  activeVersion: number | null
  enabled: boolean
}

/** GET /workflows/:id/versions/:v (read-only). */
export type WorkflowVersionDetail = {
  id: string
  version: number
  yaml: string
  prompts: { path: string; content: string }[]
  notes: string
}

export type VersionStats = {
  version: number
  jobs: number
  approvalRate: number // 0..1
  editRate: number // 0..1
  rejectionRate: number // 0..1
  avgCostUsd: number | null // null until a job of that version finishes
  avgDurationMs: number | null
}

/** GET /workflows/:id/stats?tenantId= */
export type WorkflowStats = { workflowId: string; versions: VersionStats[] }

export type SetTenantWorkflowBody = { activeVersion: number | null; enabled: boolean }

// ---------- Jobs ----------

export type JobStatus =
  | 'queued'
  | 'running'
  | 'awaiting_approval'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'over_budget'
  | 'waiting_budget'

export type StepStatus = 'pending' | 'running' | 'awaiting_approval' | 'succeeded' | 'failed' | 'skipped'

export type StepKind =
  | 'kb-retrieve'
  | 'llm'
  | 'llm-review'
  | 'check'
  | 'render'
  | 'image-generate'
  | 'approval'
  | 'metricool-schedule'
  | 'site-propose'
  | 'site-list'
  | 'kb-propose'
  | 'metrics-fetch'
  | 'audit-fetch'
  | 'url-fetch'

export type Job = {
  id: Id
  tenantId: Id
  workflowId: string
  workflowVersion: number
  workflowHash: string
  input: Record<string, unknown>
  status: JobStatus
  createdBy: Id | null
  totalCostUsd: number
  error: string | null
  createdAt: string
  updatedAt: string
}

export type JobStep = {
  id: Id
  jobId: Id
  stepId: string // the step id in workflow.yaml
  kind: StepKind
  status: StepStatus
  attempt: number
  workerId: string | null
  output: unknown
  error: string | null
  startedAt: string | null
  finishedAt: string | null
  /** assumed: the workflow.yaml `target` of the step, so an approval knows which output it edits. */
  target?: string | null
}

export type LlmCall = {
  id: Id
  stepId: string | null
  provider: string
  model: string
  promptPath: string | null
  promptHash: string | null
  tokensIn: number | null // null when the provider did not report usage
  tokensOut: number | null
  costUsd: number | null // null when the model has no price row
  latencyMs: number | null
  prompt?: string | null // omitted for tenant users
  response?: string | null
  createdAt: string
}

export type ArtifactKind = 'social_post' | 'article' | 'image' | 'audit' | 'plan'

export type Artifact = {
  id: Id
  ref: string // the attribution code a lead is logged with
  stepId: string | null
  kind: ArtifactKind
  network: string | null
  content: Record<string, unknown> | null
  mediaUrl: string | null
  externalId: string | null
  status: string
  createdAt: string
}

export type Approval = {
  id: Id
  jobStepId: Id
  stepId?: string | null // the workflow step id, joined in by GET /jobs/:id
  decidedBy: Id | null
  decision: 'approve' | 'reject'
  edits: unknown
  comment: string | null
  createdAt: string
}

/** GET /jobs/:id. assumed: an object with these keys; approvals are optional. */
export type JobDetail = {
  job: Job
  steps: JobStep[]
  llmCalls: LlmCall[]
  artifacts: Artifact[]
  approvals?: Approval[]
}

export type CreateJobBody = { tenantId: Id; workflowId: string; version?: number; input: Record<string, unknown> }

export type DecisionBody = { decision: 'approve' | 'reject'; edits?: unknown; comment?: string }

// ---------- Step outputs (back/src/workflows/schemas.ts) ----------

export type Claim = { text: string; kbEntryIds: string[] }
export type KbProposalDraft = { content: string; reason: string }
export type Gap = { claim: string; reason: string }
export type Network = 'linkedin' | 'instagram' | 'facebook' | 'gbp'

export type SocialPost = {
  network: Network
  postType: string // caso, dato, pregunta, objecion, detras-de-camaras...
  hookOptions: string[] // exactly 3 first lines
  text: string // starts with the chosen hook
  cta: string
  hashtags: string[]
  template: string
  templateFields: Record<string, string>
  slides?: { title: string; body: string }[] // carousel only
  altText: string
  imagePrompt?: string
  firstComment?: string
  linkTarget?: string // code adds UTM and ref
  claims: Claim[]
}

export type SocialPostsOutput = {
  posts: SocialPost[]
  gaps: Gap[]
  kbProposals: KbProposalDraft[]
  questionsForReviewer: string[]
}

export type ArticleOutput = {
  slug: string
  frontmatter: Record<string, unknown>
  body: string
  images: { filename: string; role: 'header' | 'case' | 'body'; prompt: string; alt: string; caption: string }[]
  internalLinks: string[]
  claims: Claim[]
  gaps: Gap[]
  kbProposals: KbProposalDraft[]
  questionsForReviewer: string[]
}

export type Severity = 'high' | 'medium' | 'low'

export type ReviewOutput = {
  verdict: 'pass' | 'fix' | 'fail'
  issues: { severity: Severity; where: string; problem: string; suggestion: string }[]
}

export type WeeklyPlanOutput = {
  slots: { date: string; network: string; pillar: string; topic: string; source: string; workflowId: string }[]
}

export type PresenceFieldsOutput = {
  resumen: string
  campos: { campo: string; texto: string; limite: number | null; nota: string }[]
  faltantes: { dato: string; motivo: string }[]
}

export type AuditOutput = {
  score: number
  summary: string
  publicTeaser: string
  servicesMatched: string[]
  deliveryMessage: string
  findings: {
    area: string
    severity: Severity
    finding: string
    evidence: string
    recommendation: string
    setupSteps: string[]
  }[]
}

/** assumed: the spec does not define the `check` step output. */
export type CheckOutput = {
  passed: boolean
  results: { check: string; passed: boolean; problems: { where: string; message: string }[] }[]
}

// ---------- Live, costs, KB ----------

export type Worker = {
  id: string
  queues: string[]
  codeVersion: string
  lastHeartbeat: string
  currentStepId: Id | null
  stuck?: boolean // assumed
}

/** GET /live. assumed shape. */
export type LiveResponse = {
  workers: Worker[]
  queues: { name: string; queued: number; active: number }[]
  running: Job[]
  paused?: boolean // assumed: the global kill switch
}

export type CostGroupBy = 'day' | 'workflow' | 'model'

/** GET /costs. assumed: rows keyed by the group (a date, a workflow id or a model). */
export type CostsResponse = {
  groupBy: CostGroupBy
  totalUsd: number
  rows: { key: string; amountUsd: number; jobs?: number; tokensIn?: number; tokensOut?: number }[]
}

export type KbProposalStatus = 'proposed' | 'confirmed' | 'rejected'

export type KbProposal = {
  id: Id
  tenantId: Id
  jobId: Id | null
  source: string
  content: string
  reason: string | null
  status: KbProposalStatus
  kbEntryId: string | null
  decidedBy: Id | null
  /** Set on confirm: price and legal facts go stale (90 and 180 days from confirmedAt). */
  kind: KbKind | null
  confirmedAt: string | null
  createdAt?: string
}

export type KbKind = 'price' | 'legal' | 'general'

/** assumed: the verbs follow the proposal statuses (confirmed, rejected). */
export type KbDecisionBody = { decision: 'confirm' | 'reject'; kind?: KbKind }

// ---------- Leads and results ----------

export type LeadChannel = 'whatsapp' | 'form' | 'call' | 'other'
export type LeadStatus = 'new' | 'talking' | 'won' | 'lost'

/** The piece a lead's ref points to. assumed: joined in by GET /leads. */
export type PieceRef = {
  artifactId: Id
  ref: string
  jobId: Id | null
  network: string | null
  workflowId: string
  workflowVersion: number
}

export type Lead = {
  id: Id
  tenantId: Id
  ref: string | null
  artifactId: Id | null
  channel: LeadChannel
  contact: string | null
  notes: string | null
  status: LeadStatus
  valueUsd: number | null
  createdAt: string
  piece?: PieceRef | null // assumed
}

export type CreateLeadBody = {
  tenantId: Id
  ref?: string
  channel: LeadChannel
  contact: string
  notes?: string
  status?: LeadStatus
  valueUsd?: number
}
export type UpdateLeadBody = Partial<Pick<Lead, 'status' | 'notes' | 'valueUsd'>>

type Outcome = { clicks: number; leads: number; wonUsd: number; costUsd: number }

/** GET /results. assumed shape: one list per piece, one per workflow version. */
export type ResultsResponse = {
  pieces: (PieceRef & Outcome & { createdAt: string })[]
  versions: ({ workflowId: string; version: number; pieces: number } & Outcome)[]
}

export type CreateTenantBody = { slug: string; name: string; monthlyLimitUsd?: number | null }
export type UpdateTenantBody = { name?: string; monthlyLimitUsd?: number | null }
export type CreateUserBody = { email: string; password: string; role: Exclude<Role, 'platform_admin'> }
export type PauseBody = { tenantId?: Id; paused: boolean }

/** Every error body: {error: {code, message}}. */
export type ApiErrorBody = { error: { code: string; message: string } }

export type ChecklistStatus = 'pending' | 'done' | 'na'
export type ChecklistProgress = {
  itemId: string
  status: ChecklistStatus
  note: string | null
  values: Record<string, string>
  updatedAt: string
  updatedBy: string | null
}
/** chars: characters of text the API read from a document (null: not read; 0: no text, e.g. a scanned PDF). */
export type ChecklistFile = { id: Id; itemId: string; fieldId: string; name: string; mime: string; size: number; createdAt: string; chars?: number | null }
/** publicBase: origin + /f/<company>; with /<task>/<field>/<name> it is the public link of a file in a public target. */
export type ChecklistResponse = { context: string; progress: ChecklistProgress[]; files: ChecklistFile[]; publicBase?: string }
export type SetChecklistBody = { tenantId: Id; status?: ChecklistStatus; note?: string | null; values?: Record<string, string>; ai?: boolean }

/** POST /checklist/scan: what a quick look at the website says about some tasks. */
export type ScanCheck = { ok: boolean; detail: string }
export type SiteFound = {
  social: Record<string, { url: string; handle: string }>
  emails: string[]
  phones: string[]
  whatsapp: string[]
  ogImage?: string
  pages: { url: string; kind: string; title: string }[]
}
export type ScanResult = { url: string; checkedAt: string; checks: Record<string, ScanCheck>; social: string[]; found: SiteFound }

/** presence-plan job output: the tasks this business needs, in stages, each with the reason. */
export type PresencePlanOutput = {
  resumen: string
  prioridad: string
  etapas: { titulo: string; objetivo: string; tareas: { id: string; motivo: string }[] }[]
  faltantes: { dato: string; motivo: string }[]
}

export type VersionKind = 'manual' | 'monthly' | 'before_plan' | 'before_ai_apply' | 'before_restore'
/** GET /companies/:id/versions item: a saved snapshot of all the company's information. */
export type Version = { id: Id; name: string; kind: VersionKind; createdAt: string; createdBy: { id: Id; email: string } | null }
export type DiffItem = { taskId: string; taskName: string; fieldId: string | null; fieldName: string | null; kind: ApiChange['kind'] | 'kit'; before: string | null; after: string | null }
/** GET /companies/:id/versions/:versionId/diff?to=; `to` null means the current state. */
export type VersionDiff = {
  from: { id: Id; name: string; createdAt: string }
  to: { id: Id; name: string; createdAt: string } | null
  sections: { sectionId: string; sectionName: string; items: DiffItem[] }[]
}
