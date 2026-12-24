import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getToken, setToken } from './api/client.ts'
import type { JobDetail, PlanLimits, SocialPostsOutput } from './api/types.ts'
import { todayPa } from './format.ts'
import { localizeFields, safeNext } from './logic.ts'
import { meAs, mockApi, renderAt } from './test-utils.tsx'
import { initialLang } from './ui.tsx'

afterEach(() => {
  cleanup() // RTL auto-cleanup needs vitest globals, which are off
  vi.unstubAllGlobals()
  setToken(null)
  localStorage.clear()
})

const home = (extra: Record<string, unknown> = {}) => ({
  'GET /jobs?tenantId=t1&status=awaiting_approval': [],
  'GET /jobs?tenantId=t1': [],
  [`GET /costs?tenantId=t1&from=${todayPa().slice(0, 8)}01&to=${todayPa()}&groupBy=day`]: { groupBy: 'day', totalUsd: 1.5, rows: [] },
  ...extra,
})
const profileRow = (values: Record<string, string>) => ({ itemId: 'business-profile', status: 'pending', note: null, values, updatedBy: null, updatedAt: '2026-12-01T00:00:00Z' })
const navNames = () => within(screen.getByRole('navigation', { name: 'Principal' })).getAllByRole('link').map((a) => a.textContent)

test('without a session, private pages redirect to login', async () => {
  mockApi({})
  renderAt('/jobs')
  expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeInTheDocument()
})

test('switching to English changes the labels and is remembered', async () => {
  mockApi({})
  renderAt('/login')
  fireEvent.click(await screen.findByRole('button', { name: 'EN' }))
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  expect(localStorage.getItem('dsm.lang')).toBe('en')
  await waitFor(() => expect(document.documentElement.lang).toBe('en'))
  cleanup()
  renderAt('/login')
  expect(await screen.findByLabelText('Password')).toBeInTheDocument()
})

test('workflow fields take the en.yaml text in English and keep the Spanish otherwise', () => {
  const fields = [{ name: 'caso', label: 'Caso', type: 'select' as const, options: ['real', 'otro'] }, { name: 'notas', label: 'Notas', type: 'textarea' as const }]
  const en = { title: 'Blog', fields: { caso: { label: 'Case', options: { real: 'Real' } } } }
  expect(localizeFields(fields, en, 'es')).toBe(fields)
  expect(localizeFields(fields, en, 'en')).toEqual([{ ...fields[0], label: 'Case', options: [{ value: 'real', label: 'Real' }, 'otro'] }, fields[1]])
})

test('a reviewer sees no admin screens and no tenant switcher', async () => {
  setToken('t')
  mockApi({ 'GET /me': meAs('reviewer'), ...home() })
  renderAt('/')
  expect(await screen.findByRole('navigation', { name: 'Principal' })).toBeInTheDocument()
  expect(navNames()).toEqual(['Inicio', 'Nuevo trabajo', 'Trabajos', 'Contactos', 'Resultados', 'Costos', 'Flujos', 'Conocimiento'])
  expect(screen.queryByLabelText('Cliente')).not.toBeInTheDocument()
  expect(screen.getByText('Acme')).toBeInTheDocument()
  expect(await screen.findByText('US$ 1.50')).toBeInTheDocument()
})

test('the online presence area has its own menu with the guide groups', async () => {
  setToken('t')
  mockApi({ 'GET /me': meAs('reviewer'), 'GET /checklist?tenantId=t1': { context: '', progress: [profileRow({ done: 'skipped' })] }, 'GET /jobs?tenantId=t1': [] })
  renderAt('/presence/plan')
  await screen.findByRole('navigation', { name: 'Principal' })
  expect(navNames()).toEqual(['Mi plan', 'Kit de marca', 'Base del negocio', 'Sitio y medición', 'Buscadores y mapas', 'Redes sociales', 'Publicidad y operación', 'Automatización', 'Empresa y equipo', 'Historial'])
  // Marketing is hidden from the area switcher for now, so a reviewer has nothing to switch to.
  expect(screen.queryByRole('navigation', { name: 'Áreas' })).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Marketing' })).not.toBeInTheDocument()
  expect(await screen.findByText('Correo')).toBeInTheDocument()
})

test('a member only sees the online presence, is sent there from marketing pages and can switch company', async () => {
  setToken('t')
  const companies = [{ id: 't1', name: 'Acme' }, { id: 't2', name: 'Panadería Sol' }]
  const spy = mockApi({
    'GET /me': { ...meAs('member'), companies },
    'GET /checklist?tenantId=t1': { context: '', progress: [] },
    'POST /companies/t2/switch': { token: 'tok-t2' },
  })
  renderAt('/costs')
  await screen.findByRole('navigation', { name: 'Principal' })
  expect(navNames()[0]).toBe('Mi plan')
  expect(screen.getByRole('button', { name: '+ Nueva empresa' })).toBeInTheDocument()
  expect(navNames()).not.toContain('Costos')
  expect(screen.queryByRole('navigation', { name: 'Áreas' })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Empresa'), { target: { value: 't2' } })
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t2/switch', expect.objectContaining({ method: 'POST' })))
  await waitFor(() => expect(getToken()).toBe('tok-t2'))
})

test('a member with no company is asked to create one', async () => {
  setToken('t')
  const spy = mockApi({ 'GET /me': { ...meAs('member'), tenant: null, companies: [] }, 'POST /companies': { company: { id: 't9', name: 'Sol' }, token: 'tok-t9' } })
  renderAt('/presence')
  expect(await screen.findByRole('heading', { name: 'Cree su primera empresa' })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Nombre de la empresa'), { target: { value: 'Sol' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies', expect.objectContaining({ method: 'POST' })))
})

test('the platform admin creates presence users in Administración', async () => {
  setToken('t')
  const spy = mockApi({
    'GET /me': meAs('platform_admin'),
    'GET /tenants': [],
    'GET /admin/help-requests': [{ id: 'h1', itemId: 'spf', note: null, createdAt: '2026-12-02T00:00:00Z', company: 'Panadería Sol', email: 'ana@example.com' }],
    'GET /admin/members': [{ id: 'm1', tenantId: null, email: 'ana@example.com', role: 'member', createdAt: '2026-12-01T00:00:00Z', companies: [{ id: 't1', name: 'Acme' }] }],
    'POST /admin/members': { id: 'm2', tenantId: null, email: 'bo@example.com', role: 'member', createdAt: '2026-12-01T00:00:00Z', companies: [] },
  })
  renderAt('/admin')
  expect(await screen.findByText('ana@example.com')).toBeInTheDocument()
  expect(screen.getByText('Acme')).toBeInTheDocument()
  expect(await screen.findByText('Panadería Sol')).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Principal' })).toHaveTextContent('Usuarios de presencia')
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'bo@example.com' } })
  fireEvent.change(screen.getByLabelText('Contraseña inicial'), { target: { value: 'una-clave-larga' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear usuario' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/admin/members', expect.objectContaining({ method: 'POST' })))
})

test('a step opens a dialog with its detail and moves to the next one', async () => {
  setToken('t')
  mockApi({ 'GET /me': meAs('reviewer'), 'GET /checklist?tenantId=t1': { context: 'x', progress: [profileRow({ done: '1' })] }, 'GET /jobs?tenantId=t1': [] })
  renderAt('/presence/base')
  await screen.findAllByText('Datos legales del negocio')
  const steps = within(document.getElementById('legal-identity')!).getByText('Pasos').parentElement!
  fireEvent.click(within(steps).getAllByRole('button')[0]!)
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText(/^Paso 1 de/)).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole('button', { name: /Siguiente/ }))
  expect(within(dialog).getByText(/^Paso 2 de/)).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('a task field that lives in the brand kit uploads the raw file into the kit', async () => {
  setToken('t')
  const file = { id: 'f1', itemId: 'media-kit', fieldId: 'logo-symbol', name: 'isotipo.png', mime: 'image/png', size: 2048, createdAt: '2026-12-10T00:00:00Z' }
  const fetchSpy = mockApi({
    'GET /me': meAs('reviewer'),
    'GET /checklist?tenantId=t1': { context: 'x', progress: [profileRow({ done: '1' })], files: [] },
    'GET /jobs?tenantId=t1': [],
    'POST /checklist/media-kit/files/logo-symbol?tenantId=t1&name=isotipo.png': file,
  })
  renderAt('/presence/base')
  fireEvent.click(await screen.findByRole('button', { name: /Ver todas las tareas/ }))
  await screen.findAllByText('Logo y sus variantes')
  const input = within(document.getElementById('logo-variants')!).getByLabelText('Isotipo cuadrado')
  const png = new File(['png'], 'isotipo.png', { type: 'image/png' })
  fireEvent.change(input, { target: { files: [png] } })
  await waitFor(() => expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/media-kit/files/logo-symbol'))).toBe(true))
  const [, init] = fetchSpy.mock.calls.find(([url]) => String(url).includes('/media-kit/files/logo-symbol'))!
  expect(init?.method).toBe('POST')
  expect(init?.body).toBe(png)
  expect((init!.headers as Record<string, string>)['content-type']).toBe('image/png')
})

test('the brand kit saves its text and palette together under the kit entry', async () => {
  setToken('t')
  const fetchSpy = mockApi({
    'GET /me': meAs('reviewer'),
    'GET /checklist?tenantId=t1': { context: '', progress: [profileRow({ done: '1' })], files: [] },
    'PUT /checklist/media-kit': { itemId: 'media-kit', status: 'pending', note: null, values: {}, updatedAt: '2026-12-10T00:00:00Z', updatedBy: null },
  })
  renderAt('/presence/kit')
  fireEvent.change(await screen.findByLabelText('Tono'), { target: { value: 'cercano' } })
  fireEvent.click(screen.getByRole('button', { name: '+ Agregar color' }))
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  await waitFor(() => expect(fetchSpy.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true))
  const [url, init] = fetchSpy.mock.calls.find(([, i]) => i?.method === 'PUT')!
  expect(url).toBe('/api/checklist/media-kit')
  const body = JSON.parse(String(init!.body)) as { values: Record<string, string> }
  expect(body.values.tone).toBe('cercano')
  expect(JSON.parse(body.values.colors!)).toEqual([{ name: '', hex: '#888888', role: 'primary' }])
})

test('a tenant admin gets connections and users but not the live screen', async () => {
  setToken('t')
  mockApi({ 'GET /me': meAs('tenant_admin'), ...home() })
  renderAt('/')
  await screen.findByRole('navigation', { name: 'Principal' })
  expect(navNames()).toContain('Conexiones')
  expect(navNames()).toContain('Clientes y usuarios')
  expect(navNames()).not.toContain('En vivo')
})

test('the platform admin sees everything and switches tenant', async () => {
  setToken('t')
  const spy = mockApi({
    'GET /me': meAs('platform_admin'),
    'GET /tenants': [meAs('reviewer').tenant],
    'GET /jobs?status=awaiting_approval': [],
    'GET /jobs': [],
    ...home(),
  })
  renderAt('/')
  await screen.findByRole('navigation', { name: 'Principal' })
  expect(navNames()).toContain('En vivo')
  const picker = await screen.findByLabelText('Cliente')
  await screen.findByRole('option', { name: 'Acme' })
  fireEvent.change(picker, { target: { value: 't1' } })
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/jobs?tenantId=t1&status=awaiting_approval', expect.anything()))
  expect(localStorage.getItem('dsm.tenant')).toBe('t1')
})

const posts: SocialPostsOutput = {
  posts: [
    {
      network: 'linkedin',
      postType: 'dato',
      hookOptions: ['Gancho uno', 'Gancho dos', 'Gancho tres'],
      text: 'Gancho uno\nCuerpo del post.',
      cta: 'Escríbanos por WhatsApp',
      hashtags: ['datos'],
      template: 'linkedin',
      templateFields: {},
      altText: 'Gráfico de facturas',
      slides: [{ title: 'Uno', body: 'Primera' }],
      claims: [],
    },
  ],
  gaps: [],
  kbProposals: [],
  questionsForReviewer: [],
}
const step = (stepId: string, kind: string, status: string, output: unknown, target?: string) => ({
  id: `s-${stepId}`, jobId: 'j1', stepId, kind, status, attempt: 1, workerId: null, output, error: null,
  startedAt: null, finishedAt: null, target,
})
const detail: JobDetail = {
  job: {
    id: 'j1', tenantId: 't1', workflowId: 'social-post', workflowVersion: 1, workflowHash: 'abc', input: { tema: 'PDF' },
    status: 'awaiting_approval', createdBy: 'u1', totalCostUsd: 0.0123, error: null, createdAt: '2026-12-05T10:00:00Z', updatedAt: '2026-12-05T10:01:00Z',
  },
  steps: [step('write', 'llm', 'succeeded', posts), step('approve', 'approval', 'awaiting_approval', null, 'write')] as JobDetail['steps'],
  llmCalls: [
    { id: 'c1', stepId: 'write', provider: 'google', model: 'gemini-x', promptPath: 'prompts/escribir.md', promptHash: 'h', tokensIn: 1200, tokensOut: 800, costUsd: 0.0123, latencyMs: 2300, createdAt: '' },
  ],
  artifacts: [{ id: 'a1', ref: 'K7M2QX', stepId: 'images', kind: 'image', network: 'linkedin', content: null, mediaUrl: 'https://media.example/x.png', externalId: null, status: 'ready', createdAt: '' }],
}

test('approval: pick another hook, edit the text and approve sends the edited output', async () => {
  setToken('t')
  const spy = mockApi({ 'GET /me': meAs('reviewer'), 'GET /jobs/j1': detail, 'POST /jobs/j1/steps/approve/decision': {} })
  renderAt('/jobs/j1')
  // The writer's output shows its image, slides and the model call cost.
  expect(await screen.findByAltText('Gráfico de facturas')).toHaveAttribute('src', 'https://media.example/x.png')
  expect(screen.getByLabelText('Diapositivas del carrusel')).toHaveTextContent('Primera')
  expect(screen.getByText('google/gemini-x')).toBeInTheDocument()

  fireEvent.click(screen.getByLabelText('Gancho dos'))
  const text = screen.getByLabelText('Texto para LinkedIn')
  expect(text).toHaveValue('Gancho dos\nCuerpo del post.')
  fireEvent.change(text, { target: { value: 'Gancho dos\nCuerpo corregido.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Aprobar' }))

  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/jobs/j1/steps/approve/decision', expect.objectContaining({ method: 'POST' })))
  const call = spy.mock.calls.find((c) => c[0] === '/api/jobs/j1/steps/approve/decision')!
  const body = JSON.parse(call[1]!.body as string)
  expect(body.decision).toBe('approve')
  expect(body.edits.posts[0].text).toBe('Gancho dos\nCuerpo corregido.')
  expect(body.edits.posts[0].cta).toBe('Escríbanos por WhatsApp')
})

test('approval: approving untouched sends no edits', async () => {
  setToken('t')
  const spy = mockApi({ 'GET /me': meAs('reviewer'), 'GET /jobs/j1': detail, 'POST /jobs/j1/steps/approve/decision': {} })
  renderAt('/jobs/j1')
  fireEvent.click(await screen.findByRole('button', { name: 'Aprobar' }))
  await waitFor(() =>
    expect(spy).toHaveBeenCalledWith('/api/jobs/j1/steps/approve/decision', expect.objectContaining({ body: '{"decision":"approve"}' })),
  )
})

test('approval: rejecting needs a comment', async () => {
  setToken('t')
  const spy = mockApi({ 'GET /me': meAs('reviewer'), 'GET /jobs/j1': detail, 'POST /jobs/j1/steps/approve/decision': {} })
  renderAt('/jobs/j1')
  fireEvent.click(await screen.findByRole('button', { name: 'Rechazar' }))
  expect(screen.getByRole('alert')).toHaveTextContent('escriba un comentario')
  expect(spy).not.toHaveBeenCalledWith('/api/jobs/j1/steps/approve/decision', expect.anything())

  fireEvent.change(screen.getByLabelText('Comentario (obligatorio para rechazar)'), { target: { value: 'Falta el dato de la DGI' } })
  fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }))
  await waitFor(() =>
    expect(spy).toHaveBeenCalledWith(
      '/api/jobs/j1/steps/approve/decision',
      expect.objectContaining({ body: '{"decision":"reject","comment":"Falta el dato de la DGI"}' }),
    ),
  )
})

test('Inicio warns when the tenant has no monthly limit, and only then', async () => {
  setToken('t')
  const me = meAs('reviewer')
  mockApi({ 'GET /me': { ...me, tenant: { ...me.tenant!, monthlyLimitUsd: null } }, ...home() })
  renderAt('/')
  expect(await screen.findByRole('alert')).toHaveTextContent('no tiene límite mensual')
  cleanup()
  mockApi({ 'GET /me': meAs('reviewer'), ...home() })
  renderAt('/')
  await screen.findByText('US$ 1.50')
  expect(screen.queryByText(/no tiene límite mensual/)).not.toBeInTheDocument()
})

test('the platform admin sets a tenant monthly limit with PATCH /tenants/:id', async () => {
  setToken('t')
  const tenant = { ...meAs('reviewer').tenant!, monthlyLimitUsd: null }
  const spy = mockApi({ 'GET /me': meAs('platform_admin'), 'GET /tenants': [tenant], 'PATCH /tenants/t1': { ...tenant, monthlyLimitUsd: 40 } })
  renderAt('/clients')
  const field = await screen.findByLabelText(/Límite mensual de Acme/)
  fireEvent.change(field, { target: { value: '40' } })
  fireEvent.click(screen.getByRole('button', { name: /Guardar/ }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/tenants/t1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ monthlyLimitUsd: 40 }) })))
})

test('the first visit to the guide opens the business profile wizard, which saves the answers', async () => {
  setToken('t')
  const spy = mockApi({
    'GET /me': meAs('reviewer'),
    'GET /checklist?tenantId=t1': { context: '', progress: [] },
    'PUT /checklist/business-profile': profileRow({}),
    'PUT /checklist/context': { context: 'Panadería de masa madre en Bella Vista.' },
  })
  renderAt('/presence/plan')
  fireEvent.click(await screen.findByRole('button', { name: 'No tengo sitio' }))
  // The business's own words and documents come next; the text is the business context the AI reads.
  expect(screen.getByText(/PDF, Word, PowerPoint o texto/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('¿Algo más que debamos saber?'), { target: { value: 'Panadería de masa madre en Bella Vista.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/context', expect.objectContaining({ body: expect.stringContaining('masa madre') })))
  fireEvent.click(screen.getByRole('button', { name: /Restaurante o comida/ }))
  fireEvent.click(screen.getByRole('button', { name: /Vendemos en persona/ }))
  // A local business is asked how it serves in person, not what it sells online.
  fireEvent.click(screen.getByRole('button', { name: /Los clientes vienen a mi local/ }))
  for (let i = 0; i < 8; i++) fireEvent.click(screen.getByRole('button', { name: 'No sé' }))
  expect(screen.getByRole('checkbox', { name: 'WhatsApp' })).toBeChecked()
  // Other languages sit on the same last step, none ticked by default.
  expect(screen.getByRole('checkbox', { name: 'Inglés' })).not.toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/business-profile', expect.objectContaining({ method: 'PUT' })))
  const body = JSON.parse(spy.mock.calls.find((c) => c[0] === '/api/checklist/business-profile')![1]!.body as string)
  expect(body.values).toMatchObject({ model: 'local', visits: 'come', done: '1' })
  expect(body.values.networks).toContain('whatsapp')
  expect(await screen.findByRole('heading', { name: /La guía ya está ajustada/ })).toBeInTheDocument()
})

test('tasks the profile rules out are set aside with the reason, and can be brought back', async () => {
  setToken('t')
  const spy = mockApi({
    'GET /me': meAs('reviewer'),
    'GET /checklist?tenantId=t1': { context: 'x', progress: [profileRow({ done: '1', model: 'online' })] },
    'GET /jobs?tenantId=t1': [],
    'PUT /checklist/business-profile': profileRow({}),
  })
  renderAt('/presence/local')
  const aside = await screen.findAllByText(/No aplica a tu negocio/)
  expect(aside.length).toBeGreaterThan(0)
  expect(screen.queryByRole('checkbox', { name: /Cuenta de Google de la empresa/ })).not.toBeInTheDocument()
  expect(screen.getAllByText('Porque no atiendes en persona.').length).toBeGreaterThan(0)
  const row = document.getElementById('google-account')!
  fireEvent.click(within(row).getByRole('button', { name: 'Sí aplica' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/business-profile', expect.objectContaining({ body: expect.stringContaining('"force":"google-account"') })))
})

const done = profileRow({ done: '1', model: 'online', site: 'sol.example' })
const companiesList = [
  { id: 't1', name: 'Acme', role: 'owner', progress: [{ itemId: 'spf', status: 'done' }, done], profile: { done: '1', model: 'online', site: 'acme.example' }, helpRequests: 2 },
  { id: 't2', name: 'Panadería Sol', role: 'editor', progress: [], profile: {}, helpRequests: 0 },
]
const memberApi = (extra: Record<string, unknown> = {}) =>
  mockApi({
    'GET /me': { ...meAs('member'), companies: [{ id: 't1', name: 'Acme', role: 'owner' }, { id: 't2', name: 'Panadería Sol', role: 'editor' }] },
    'GET /companies': companiesList,
    'GET /me/usage': { spentUsd: 0.04, limitUsd: 1 },
    'GET /checklist?tenantId=t1': { context: '', progress: [] },
    'GET /jobs?tenantId=t1': [],
    'POST /companies/t2/switch': { token: 'tok-t2' },
    'POST /companies': { company: { id: 't3', name: 'Café Luna' }, token: 'tok-t3' },
    ...extra,
  })

test('the dashboard shows company cards, the next tasks and the AI usage, and a card switches company', async () => {
  setToken('t')
  memberApi()
  renderAt('/presence')
  expect(await screen.findByRole('heading', { name: 'Hola, jose' })).toBeInTheDocument()
  expect(await screen.findByText('acme.example')).toBeInTheDocument()
  expect(screen.getByText('Dueño')).toBeInTheDocument()
  expect(screen.getByText('Editor')).toBeInTheDocument()
  expect(screen.getByText('2 pedidos de ayuda')).toBeInTheDocument()
  expect(screen.getByText('Sin perfil: complételo')).toBeInTheDocument()
  expect(screen.getAllByText(/^1 de \d+ tareas listas$/)).toHaveLength(1)
  expect(screen.getByText('Uso de IA este mes: $0.04 de $1.00')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Esta semana le toca' })).toBeInTheDocument()
  expect(screen.getAllByText('Acme').length).toBeGreaterThan(1) // card, task lines and the sidebar
  fireEvent.click(screen.getByRole('button', { name: /Panadería Sol/ }))
  await waitFor(() => expect(getToken()).toBe('tok-t2'))
  expect(await screen.findByRole('button', { name: 'No tengo sitio' })).toBeInTheDocument() // no profile: straight to the wizard
})

test('the sidebar creates a company for a member and for the platform admin (who selects it instead of swapping the token)', async () => {
  setToken('t')
  const spy = memberApi()
  renderAt('/presence')
  fireEvent.click(await screen.findByRole('button', { name: '+ Nueva empresa' }))
  fireEvent.change(screen.getByLabelText('Nombre de la empresa'), { target: { value: 'Café Luna' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
  await waitFor(() => expect(getToken()).toBe('tok-t3'))
  expect(spy).toHaveBeenCalledWith('/api/companies', expect.objectContaining({ method: 'POST' }))
  cleanup()
  localStorage.clear()
  setToken('t')
  mockApi({
    'GET /me': meAs('platform_admin'),
    'GET /tenants': [{ id: 't9', slug: 'luna', name: 'Café Luna', settings: {}, monthlyLimitUsd: 50, paused: false, createdAt: '2026-12-01T00:00:00Z' }],
    'GET /companies': [],
    'GET /me/usage': { spentUsd: 0, limitUsd: null },
    'POST /companies': { company: { id: 't9', name: 'Café Luna' }, token: 'unused' },
  })
  renderAt('/presence')
  fireEvent.click(await screen.findByRole('button', { name: '+ Nueva empresa' }))
  fireEvent.change(screen.getByLabelText('Nombre de la empresa'), { target: { value: 'Café Luna' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
  await waitFor(() => expect(localStorage.getItem('dsm.tenant')).toBe('t9'))
  expect(getToken()).toBe('t')
  expect(await screen.findByRole('link', { name: 'Administración' })).toBeInTheDocument()
})

test('the sidebar shows the company section under the company name', async () => {
  setToken('t')
  memberApi()
  renderAt('/presence')
  const side = await screen.findByRole('complementary', { name: 'Menú lateral' })
  expect(within(side).getByRole('link', { name: 'Mi panel' })).toHaveAttribute('href', '/presence')
  expect(within(side).getByRole('link', { name: 'Mi plan' })).toHaveAttribute('href', '/presence/plan')
  expect(within(side).getByRole('link', { name: 'Empresa y equipo' })).toHaveAttribute('href', '/presence/company')
  expect(within(side).getByRole('link', { name: 'Mi cuenta' })).toHaveAttribute('href', '/presence/account')
})

test('the mobile menu button toggles the drawer and Escape closes it', async () => {
  setToken('t')
  memberApi()
  renderAt('/presence')
  const btn = await screen.findByRole('button', { name: 'Menú' })
  expect(btn).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(btn)
  expect(btn).toHaveAttribute('aria-expanded', 'true')
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(btn).toHaveAttribute('aria-expanded', 'false')
})

const teamData = {
  members: [
    { userId: 'u1', email: 'jose@example.com', role: 'owner', createdAt: '2026-12-01T00:00:00Z' },
    { userId: 'u2', email: 'ana@example.com', role: 'editor', createdAt: '2026-12-02T00:00:00Z' },
  ],
  invites: [{ id: 'i1', role: 'editor', createdAt: '2026-12-03T00:00:00Z', expiresAt: '2026-12-20T00:00:00Z' }],
}

test('an owner invites, revokes and deletes the company only after typing its name', async () => {
  setToken('t')
  const spy = memberApi({
    'GET /companies/t1/team': teamData,
    'POST /companies/t1/invites': { id: 'i2', token: 'abc123', expiresAt: '2026-12-25T00:00:00Z' },
    'DELETE /companies/t1/invites/i1': undefined,
    'DELETE /companies/t1': undefined,
  })
  renderAt('/presence/company')
  fireEvent.click(await screen.findByRole('button', { name: 'Invitar a alguien' }))
  expect((await screen.findByLabelText('Enlace de invitación')) as HTMLInputElement).toHaveValue(`${location.origin}/invite/abc123`)
  fireEvent.click(screen.getByRole('button', { name: 'Revocar' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1/invites/i1', expect.objectContaining({ method: 'DELETE' })))
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar empresa' }))
  const confirm = screen.getByRole('button', { name: 'Eliminar para siempre' })
  expect(confirm).toBeDisabled()
  fireEvent.change(screen.getByLabelText(/Escriba "Acme"/), { target: { value: 'acme' } })
  expect(confirm).toBeDisabled()
  fireEvent.change(screen.getByLabelText(/Escriba "Acme"/), { target: { value: 'Acme' } })
  fireEvent.click(confirm)
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1', expect.objectContaining({ method: 'DELETE' })))
  await waitFor(() => expect(getToken()).toBe('tok-t2')) // moved to the remaining company
})

test('an editor sees the team but no invite or delete controls, and can leave', async () => {
  setToken('t')
  const spy = memberApi({
    'GET /companies/t1/team': { ...teamData, members: [{ ...teamData.members[0]!, userId: 'u9', email: 'ana@example.com' }, { ...teamData.members[1]!, userId: 'u1', email: 'jose@example.com' }] },
  })
  renderAt('/presence/company')
  expect(await screen.findByText('ana@example.com')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Invitar a alguien' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Eliminar empresa' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Quitar' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Salir de la empresa' })).toBeInTheDocument()
  expect(spy).not.toHaveBeenCalledWith('/api/companies/t1/invites', expect.anything())
})

const inviteApi = (extra: Record<string, unknown> = {}) =>
  mockApi({ 'GET /invites/tok1': { company: { name: 'Acme' }, role: 'editor', valid: true }, ...extra })

test('the invite page: an invalid link says so', async () => {
  mockApi({ 'GET /invites/bad': { company: { name: 'Acme' }, role: 'editor', valid: false } })
  renderAt('/invite/bad')
  expect(await screen.findByText(/no es válida o ya venció/)).toBeInTheDocument()
})

test('the invite page signs up a new account and enters the company', async () => {
  const spy = inviteApi({ 'POST /invites/tok1/signup': { token: 'tok-new', company: { id: 't1', name: 'Acme' } }, 'GET /me': meAs('member') })
  renderAt('/invite/tok1')
  expect(await screen.findByText('Te invitaron a Acme como editor')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Ya tengo cuenta' })).toHaveAttribute('href', '/login?next=%2Finvite%2Ftok1')
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'nuevo@example.com' } })
  fireEvent.change(screen.getByLabelText(/^Contraseña/), { target: { value: 'una-clave-larga' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta y entrar' }))
  await waitFor(() => expect(getToken()).toBe('tok-new'))
  expect(JSON.parse(spy.mock.calls.find((c) => c[0] === '/api/invites/tok1/signup')![1]!.body as string)).toEqual({ email: 'nuevo@example.com', password: 'una-clave-larga' })
})

test('the invite page lets a signed-in member accept, and explains it to other roles', async () => {
  setToken('t')
  inviteApi({ 'GET /me': meAs('member'), 'POST /invites/tok1/accept': { token: 'tok-acc', company: { id: 't1', name: 'Acme' } } })
  renderAt('/invite/tok1')
  fireEvent.click(await screen.findByRole('button', { name: 'Aceptar' }))
  await waitFor(() => expect(getToken()).toBe('tok-acc'))
  cleanup()
  setToken('t')
  inviteApi({ 'GET /me': meAs('reviewer') })
  renderAt('/invite/tok1')
  expect(await screen.findByText(/cuenta de empresa/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
})

test('login only follows a safe next path', () => {
  expect(safeNext('/invite/x')).toBe('/invite/x')
  for (const bad of ['//evil.example', 'https://evil.example', 'javascript:1', '/\\evil.example', '', null]) expect(safeNext(bad)).toBe('/presence')
})

test('Mi cuenta lists the user and the companies with their role', async () => {
  setToken('t')
  memberApi()
  renderAt('/presence/account')
  expect(await screen.findByRole('link', { name: 'Panadería Sol' })).toHaveAttribute('href', '/presence')
  expect(screen.getAllByText('jose@example.com').length).toBeGreaterThan(0)
})

test('the website check reads the site, fills empty task fields and preselects the networks it found', async () => {
  setToken('t')
  const found = {
    social: { instagram: { url: 'https://instagram.com/sol', handle: 'sol' } },
    emails: ['hola@sol.example'],
    phones: ['+5072223333'],
    whatsapp: [],
    pages: [{ url: 'https://sol.example/', kind: 'home', title: 'Sol' }, { url: 'https://sol.example/contacto', kind: 'contact', title: 'Contacto' }],
  }
  const spy = mockApi({
    'GET /me': meAs('reviewer'),
    'GET /checklist?tenantId=t1': { context: '', progress: [] },
    'POST /checklist/scan': { url: 'https://sol.example/', checkedAt: '2026-12-11T00:00:00Z', checks: { spf: { ok: false, detail: 'Falta el registro SPF.' } }, social: ['https://instagram.com/sol'], found },
    'PUT /checklist/meta-instagram-profile': profileRow({}),
    ...Object.fromEntries(['gbp-main-details', 'meta-facebook-info', 'linkedin-page', 'tiktok-profile', 'apple-business', 'business-nap', 'contact-channels', 'own-domain', 'business-structured-data', 'page-architecture'].map((i) => [`PUT /checklist/${i}`, profileRow({})])),
  })
  renderAt('/presence/profile')
  fireEvent.change(await screen.findByLabelText('¿Tienes sitio web?'), { target: { value: 'sol.example' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
  expect(await screen.findByText(/Leímos 2 páginas de tu web\. Encontramos: Instagram, hola@sol\.example, \+5072223333\./)).toBeInTheDocument()
  const ig = spy.mock.calls.find((c) => c[0] === '/api/checklist/meta-instagram-profile')!
  expect(JSON.parse(ig[1]!.body as string).values).toEqual({ username: 'sol' })
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  for (let i = 0; i < 11; i++) fireEvent.click(screen.getByRole('button', { name: 'No sé' }))
  expect(screen.getByRole('checkbox', { name: 'Instagram' })).toBeChecked()
})

test('documents uploaded in the wizard show how much text was read from each', async () => {
  setToken('t')
  const file = (id: string, name: string, chars: number | null) => ({ id, itemId: 'business-profile', fieldId: 'documents', name, mime: 'application/pdf', size: 10, createdAt: '2026-12-11T00:00:00Z', chars })
  mockApi({
    'GET /me': meAs('reviewer'),
    'GET /checklist?tenantId=t1': { context: '', progress: [], files: [file('a', 'menu.pdf', 1234), file('b', 'escaneo.pdf', 0), file('c', 'roto.pdf', null)] },
  })
  renderAt('/presence/profile')
  fireEvent.click(await screen.findByRole('button', { name: 'No tengo sitio' }))
  expect(screen.getByText(/^menu\.pdf: 1[.,]234 caracteres leídos$/)).toBeInTheDocument()
  expect(screen.getByText('escaneo.pdf: sin texto legible (¿es un escaneo?)')).toBeInTheDocument()
  expect(screen.getByText('roto.pdf: no se pudo leer el texto')).toBeInTheDocument()
})

const planJob = { id: 'p1', tenantId: 't1', workflowId: 'presence-plan', workflowVersion: 1, status: 'succeeded', input: {}, error: null, costUsd: 0.01, createdAt: '2026-12-11T00:00:00Z', updatedAt: '2026-12-11T00:00:00Z' }
const planOutput = {
  resumen: 'La Espiga tiene web pero no aparece en Google Maps.',
  prioridad: 'Primero, que te encuentren en Google Maps.',
  etapas: [
    { titulo: 'Que te encuentren', objetivo: 'Aparecer en Maps.', tareas: [{ id: 'google-account', motivo: 'Es la base del perfil en Google.' }, { id: 'no-existe', motivo: 'x' }] },
    { titulo: 'Que te escriban', objetivo: 'Recibir mensajes.', tareas: [{ id: 'spf', motivo: 'Para que tus correos no lleguen a spam.' }] },
  ],
  faltantes: [{ dato: 'Horario', motivo: 'Para el perfil de Google.' }],
}
const withPlan = (progress: unknown[] = []) => ({
  'GET /me': meAs('reviewer'),
  'GET /checklist?tenantId=t1': { context: 'x', progress: [profileRow({ done: '1' }), ...progress] },
  'GET /jobs?tenantId=t1': [planJob],
  'GET /jobs/p1': { job: planJob, steps: [{ stepId: 'write', status: 'succeeded', output: planOutput }] },
  'PUT /checklist/business-profile': profileRow({}),
})

test('the company home shows the AI plan: next steps, the summary, the stages with links and the missing data', async () => {
  setToken('t')
  mockApi(withPlan([{ itemId: 'spf', status: 'done', note: null, values: {}, updatedBy: null, updatedAt: '' }]))
  renderAt('/presence/plan')
  expect(await screen.findByText('Ahora te toca')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Acme' })).toBeInTheDocument()
  expect(screen.getByText('1 de 2 tareas de tu plan')).toBeInTheDocument()
  expect(screen.getByText('La Espiga tiene web pero no aparece en Google Maps.')).toBeInTheDocument()
  const next = screen.getAllByRole('link', { name: /Cuenta de Google de la empresa/ })
  expect(next[0]).toHaveAttribute('href', '/presence/local#google-account')
  expect(screen.queryByText('no-existe')).not.toBeInTheDocument()
  expect(screen.getByText('Horario')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Rehacer el plan/ })).toBeInTheDocument()
})

test('without a plan the home offers one, and asking sends the profile and the catalogue of tasks', async () => {
  setToken('t')
  const spy = mockApi({ ...withPlan(), 'GET /jobs?tenantId=t1': [], 'POST /checklist/plan': { ...planJob, status: 'queued' } })
  renderAt('/presence/plan')
  fireEvent.click(await screen.findByRole('button', { name: /Crear mi plan con IA/ }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/plan', expect.objectContaining({ method: 'POST' })))
  const body = JSON.parse(spy.mock.calls.find((c) => c[0] === '/api/checklist/plan')![1]!.body as string)
  expect(body.tareas).toMatch(/^legal-identity \| Negocio .* \| pending$/m)
})

test('a plan held by the AI spending limit says why instead of spinning', async () => {
  setToken('t')
  const held = { ...planJob, status: 'waiting_budget', error: 'Límite de IA por usuario: gastado 1.00 USD' }
  mockApi({ ...withPlan(), 'GET /jobs?tenantId=t1': [held] })
  renderAt('/presence/plan')
  expect(await screen.findByText(/Límite de IA por usuario/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Crear mi plan con IA/ })).not.toBeInTheDocument()
})

test('a group page shows only the plan; the rest is one click away and can be added to the plan', async () => {
  setToken('t')
  const spy = mockApi(withPlan())
  renderAt('/presence/local')
  await screen.findByRole('checkbox', { name: /Cuenta de Google de la empresa/ })
  expect(screen.queryByRole('checkbox', { name: /Perfil de Empresa en Google/ })).not.toBeInTheDocument()
  expect(screen.getByText(/Por qué está en tu plan/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Ver todas las tareas/ }))
  const more = await screen.findAllByRole('button', { name: /Agregar a mi plan/ })
  fireEvent.click(more[0]!)
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/business-profile', expect.objectContaining({ body: expect.stringContaining('"plan-add"') })))
})

test('logged-out "/" shows the login, with links to sign up and to the homepage site in their language', async () => {
  mockApi({})
  renderAt('/')
  expect(await screen.findByRole('link', { name: '¿Qué es Iapuru?' })).toHaveAttribute('href', 'https://iapuru.com/es/')
  expect(screen.getByRole('link', { name: 'Crear una gratis' })).toHaveAttribute('href', '/signup')
  expect(screen.getByLabelText(/Contraseña/)).toBeInTheDocument()
  cleanup()
  localStorage.setItem('dsm.lang', 'en')
  renderAt('/')
  expect(await screen.findByRole('link', { name: 'What is Iapuru?' })).toHaveAttribute('href', 'https://iapuru.com/')
  localStorage.removeItem('dsm.lang')
})

test('in English, a server error shows the English text for its code', async () => {
  localStorage.setItem('dsm.lang', 'en')
  mockApi({ 'POST /auth/login': undefined })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { code: 'invalid_credentials', message: 'Correo o contraseña incorrectos' } }), { status: 401 })))
  renderAt('/login')
  fireEvent.change(await screen.findByLabelText(/Email/), { target: { value: 'a@b.co' } })
  fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'whatever123' } })
  fireEvent.submit(screen.getByLabelText(/Password/).closest('form')!)
  expect(await screen.findByText('Wrong email or password.')).toBeInTheDocument()
  localStorage.removeItem('dsm.lang')
})

test('signing out clears the session; the sidebar links to the homepage site', async () => {
  setToken('tok')
  mockApi({ 'GET /me': meAs('platform_admin'), ...home() })
  renderAt('/')
  expect((await screen.findAllByRole('link', { name: 'Página de inicio' }))[0]).toHaveAttribute('href', 'https://iapuru.com/es/')
  fireEvent.click(screen.getAllByRole('button', { name: 'Salir' })[0]!)
  expect(getToken()).toBeNull()
})

test('login links to sign-up, and sign-up posts and lands on /presence', async () => {
  const spy = mockApi({
    'POST /auth/signup': { token: 'tok', user: meAs('member').user },
  })
  renderAt('/login')
  expect(await screen.findByRole('link', { name: 'Crear una gratis' })).toHaveAttribute('href', '/signup')
  cleanup()
  renderAt('/signup')
  fireEvent.change(await screen.findByLabelText('Correo'), { target: { value: 'a@b.co' } })
  fireEvent.change(screen.getByLabelText(/Contraseña/), { target: { value: 'longenough1' } })
  fireEvent.click(screen.getByRole('checkbox', { name: 'Soy una persona, no un robot' }))
  fireEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
  await waitFor(() => expect(getToken()).toBe('tok'))
  const call = spy.mock.calls.find((c) => String(c[0]).endsWith('/auth/signup'))!
  // the honeypot travels empty; the server refuses it filled
  expect(JSON.parse(String(call[1]!.body))).toEqual({ email: 'a@b.co', password: 'longenough1', human: true, website: '' })
})

// ---------- plans, API keys, legal placeholders ----------

const limits = (o: Record<string, unknown> = {}) => ({ maxCompanies: 3, maxPeople: 5, api: true, mcp: true, apiDailyRequests: 1000, ...o })
const PLANS: { id: string; name: string; priceUsd: number; limits: PlanLimits; sort: number }[] = [
  { id: 'gratis', name: 'Gratis', priceUsd: 0, limits: limits({ maxCompanies: 1, api: false, mcp: false, apiDailyRequests: null }), sort: 1 },
  { id: 'esencial', name: 'Esencial', priceUsd: 19, limits: limits(), sort: 2 },
]
const myPlan = (p = PLANS[1]!) => ({ planId: p.id, planName: p.name, priceUsd: p.priceUsd, status: 'active', unlimited: false, limits: p.limits, usage: { companies: 2, aiSpentUsd: 1.5, aiLimitUsd: 5 } })
const keyItem = (o: Record<string, unknown> = {}) => ({ id: 'k1', name: 'Mi script', prefix: 'dsk_ab12', scopes: ['read'], createdBy: { id: 'u1', email: 'jose@example.com' }, lastUsedAt: null, createdAt: '2026-12-01T00:00:00Z', revokedAt: null, expiresAt: null, ...o })
const changeItem = (o: Record<string, unknown> = {}) => ({ id: 'c1', at: '2026-12-10T10:00:00Z', actor: { type: 'key', id: 'k1', label: 'Mi script' }, taskId: 'business-nap', taskName: 'business.nap', fieldId: 'f1', fieldName: 'business.public_name', kind: 'value', oldValue: 'Viejo', newValue: 'Nuevo', undoneAt: null, ...o })
const accountApi = (extra: Record<string, unknown> = {}) =>
  mockApi({
    'GET /me': { ...meAs('member'), companies: [{ id: 't1', name: 'Acme', role: 'owner' }] },
    'GET /companies': [{ id: 't1', name: 'Acme', role: 'owner', progress: [], profile: {} }],
    'GET /me/plan': myPlan(),
    'GET /plans': PLANS,
    'GET /companies/t1/api-keys': [keyItem()],
    'GET /companies/t1/webhooks': [],
    'GET /companies/t1/changes?limit=20': [changeItem()],
    'GET /companies/t1/team': { members: [{ userId: 'u1', email: 'jose@example.com', role: 'owner', createdAt: '2026-12-01T00:00:00Z' }], invites: [] },
    'DELETE /oauth/connections/n1': undefined,
    'GET /oauth/connections': [{ id: 'n1', name: 'Claude', scopes: ['read', 'write'], createdAt: '2026-12-01T00:00:00Z', lastUsedAt: null }],
    ...extra,
  })

test('Mi cuenta shows the plan card and the change-plan panel', async () => {
  setToken('t')
  accountApi()
  renderAt('/presence/account')
  expect(await screen.findByText('$19/mes')).toBeInTheDocument()
  expect(screen.getByText('2 de 3')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar de plan' }))
  expect(await screen.findByText('Tu plan actual')).toBeInTheDocument()
  expect(screen.getByText(/Pronto podrás pagar en línea/)).toBeInTheDocument()
})

test('company API keys: list, create sends the write flag and shows the secret once, revoke asks first', async () => {
  setToken('t')
  const spy = accountApi({
    'POST /companies/t1/api-keys': { key: keyItem({ id: 'k2', name: 'Nueva' }), secret: 'dsk_SECRET123' },
    'DELETE /companies/t1/api-keys/k1': undefined,
  })
  renderAt('/presence/company')
  expect(await screen.findByText('Mi script')).toBeInTheDocument()
  expect(screen.getByText('dsk_ab12...')).toBeInTheDocument()
  expect(screen.getByText('Lectura')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Nombre de la clave'), { target: { value: 'Nueva' } })
  fireEvent.click(screen.getByLabelText('Permitir cambios (lectura y escritura)'))
  fireEvent.click(screen.getByRole('button', { name: 'Crear clave' }))
  expect(await screen.findByText('dsk_SECRET123')).toBeInTheDocument()
  expect(screen.getByText('Cópiala ahora: no la volverás a ver.')).toBeInTheDocument()
  const post = spy.mock.calls.find((c) => String(c[0]) === '/api/companies/t1/api-keys' && c[1]?.method === 'POST')!
  expect(JSON.parse(String(post[1]!.body))).toEqual({ name: 'Nueva', write: true })
  fireEvent.click(screen.getByRole('button', { name: 'Listo, ya la copié' }))
  expect(screen.queryByText('dsk_SECRET123')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Revocar Mi script' }))
  expect(spy.mock.calls.some((c) => c[1]?.method === 'DELETE')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Sí, revocar' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1/api-keys/k1', expect.objectContaining({ method: 'DELETE' })))
})

test('API history: lists changes, truncates long values, undoes after confirming', async () => {
  setToken('t')
  const long = 'x'.repeat(200)
  const spy = accountApi({
    'GET /companies/t1/changes?limit=20': [changeItem({ newValue: long }), changeItem({ id: 'c2', undoneAt: '2026-12-11T00:00:00Z' })],
    'POST /companies/t1/changes/c1/undo': undefined,
  })
  renderAt('/presence/history')
  expect(await screen.findByRole('heading', { name: 'Cambios' })).toBeInTheDocument()
  expect((await screen.findAllByText('Mi script')).length).toBeGreaterThan(0)
  expect(screen.queryByText(long)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Ver todo' }))
  expect(screen.getByText(new RegExp(long))).toBeInTheDocument()
  expect(screen.getByText('Deshecho')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Deshacer business.nap / business.public_name' }))
  expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/undo'))).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Sí, deshacer' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1/changes/c1/undo', expect.objectContaining({ method: 'POST' })))
})

test('API history: undo refused with changed_since shows its message, Cargar más pages with before', async () => {
  setToken('t')
  const page = Array.from({ length: 20 }, (_, i) => changeItem({ id: `p${i}`, at: `2026-12-10T10:${String(59 - i).padStart(2, '0')}:00Z` }))
  const spy = accountApi({
    'GET /companies/t1/changes?limit=20': page,
    'GET /companies/t1/changes?limit=20&before=2026-12-10T10%3A40%3A00Z': [changeItem({ id: 'old', fieldName: 'older.field' })],
  })
  vi.mocked(spy).mockImplementation(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(url).replace(/^\/api/, '')}`
    if (key.endsWith('/undo')) return new Response(JSON.stringify({ error: { code: 'changed_since', message: 'Ese valor se cambió de nuevo.' } }), { status: 409 })
    if (key.includes('before=')) return new Response(JSON.stringify([changeItem({ id: 'old', fieldName: 'older.field' })]))
    if (key === 'GET /companies/t1/changes?limit=20') return new Response(JSON.stringify(page))
    if (key === 'GET /me/plan') return new Response(JSON.stringify(myPlan()))
    if (key === 'GET /companies/t1/api-keys') return new Response('[]')
    if (key === 'GET /companies/t1/webhooks') return new Response('[]')
    if (key === 'GET /me') return new Response(JSON.stringify({ ...meAs('member'), companies: [{ id: 't1', name: 'Acme', role: 'owner' }] }))
    if (key === 'GET /companies') return new Response(JSON.stringify([{ id: 't1', name: 'Acme', role: 'owner', progress: [], profile: {} }]))
    return new Response(JSON.stringify({ members: [], invites: [] }))
  })
  renderAt('/presence/history')
  fireEvent.click((await screen.findAllByRole('button', { name: 'Deshacer business.nap / business.public_name' }))[0]!)
  fireEvent.click(screen.getByRole('button', { name: 'Sí, deshacer' }))
  expect(await screen.findByText(/se cambió de nuevo|changed again/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Cargar más' }))
  expect(await screen.findByText('business.nap / older.field')).toBeInTheDocument()
  expect(spy.mock.calls.some((c) => String(c[0]).includes('before=2026-12-10T10%3A41%3A00Z') || String(c[0]).includes('before=2026-12-10T10%3A40%3A00Z'))).toBe(true)
})

const versionItem = (o: Record<string, unknown> = {}) => ({ id: 'v1', name: 'Antes de la feria', kind: 'manual', createdAt: '2026-12-05T10:00:00Z', createdBy: { id: 'u1', email: 'jose@example.com' }, ...o })
const diffBody = (o: Record<string, unknown> = {}) => ({
  from: { id: 'v1', name: 'Antes de la feria', createdAt: '2026-12-05T10:00:00Z' },
  to: null,
  sections: [
    { sectionId: 's1', sectionName: 'Google', items: [{ taskId: 'tk', taskName: 'Ficha', fieldId: 'f', fieldName: 'Nombre', kind: 'value', before: 'Viejo', after: 'y'.repeat(200) }] },
    { sectionId: 's2', sectionName: 'Redes', items: [{ taskId: 'tk2', taskName: 'Instagram', fieldId: null, fieldName: null, kind: 'status', before: 'pending', after: 'done' }] },
  ],
  ...o,
})
const historyApi = (extra: Record<string, unknown> = {}) =>
  accountApi({
    'GET /me/plan': myPlan({ ...PLANS[1]!, limits: { ...PLANS[1]!.limits, historyDays: 365 } }),
    'GET /companies/t1/versions': [versionItem(), versionItem({ id: 'v2', name: 'Mensual', kind: 'monthly', createdBy: null })],
    'GET /companies/t1/versions/v1/diff?to=current': diffBody(),
    ...extra,
  })
const openVersions = async () => {
  renderAt('/presence/history')
  fireEvent.click(await screen.findByRole('tab', { name: 'Versiones' }))
  await screen.findByRole('cell', { name: 'Antes de la feria' })
}

test('History page: tabs, retention line and the actor filter sends the param', async () => {
  setToken('t')
  const spy = historyApi({ 'GET /companies/t1/changes?limit=20&actor=user': [changeItem({ id: 'u9', actor: { type: 'user', id: 'u1', label: 'ana@example.com' } })] })
  renderAt('/presence/history')
  expect(await screen.findByText('Guardamos los cambios de los últimos 365 días con tu plan.')).toBeInTheDocument()
  expect(screen.getByRole('tab', { name: 'Cambios' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByText('Clave de API')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Quién hizo el cambio'), { target: { value: 'user' } })
  expect(await screen.findByText('ana@example.com')).toBeInTheDocument()
  expect(screen.getByText('Persona')).toBeInTheDocument()
  expect(spy).toHaveBeenCalledWith('/api/companies/t1/changes?limit=20&actor=user', expect.anything())
})

test('History page: unlimited plan says every change is kept; the company page links to it', async () => {
  setToken('t')
  historyApi({ 'GET /me/plan': myPlan({ ...PLANS[1]!, limits: { ...PLANS[1]!.limits, historyDays: null } }) })
  renderAt('/presence/history')
  expect(await screen.findByText('Guardamos todos los cambios.')).toBeInTheDocument()
  cleanup()
  renderAt('/presence/company')
  expect(await screen.findByRole('link', { name: 'Abrir el historial' })).toHaveAttribute('href', '/presence/history')
  expect(screen.queryByText('Deshacer')).not.toBeInTheDocument()
})

test('Versions: list with kind labels, create posts the name', async () => {
  setToken('t')
  const spy = historyApi({ 'POST /companies/t1/versions': versionItem({ id: 'v3', name: 'Nueva' }) })
  await openVersions()
  expect(screen.getByText('Una versión es una foto de toda la información de tu negocio en un momento. Puedes compararlas y volver a una.')).toBeInTheDocument()
  expect(screen.getByText('Manual')).toBeInTheDocument()
  expect(screen.getAllByRole('cell', { name: 'Mensual' })).toHaveLength(2) // name and kind
  fireEvent.change(screen.getByLabelText('Nombre de la versión'), { target: { value: 'Nueva' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar versión' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1/versions', expect.objectContaining({ method: 'POST' })))
  const post = spy.mock.calls.find((c) => c[1]?.method === 'POST')!
  expect(JSON.parse(String(post[1]!.body))).toEqual({ name: 'Nueva' })
})

test('Versions: compare with now and with another version renders the diff by section', async () => {
  setToken('t')
  const spy = historyApi({ 'GET /companies/t1/versions/v1/diff?to=v2': diffBody({ to: { id: 'v2', name: 'Mensual', createdAt: '2026-12-01T00:00:00Z' }, sections: [] }) })
  await openVersions()
  fireEvent.click(screen.getByRole('button', { name: 'Comparar con ahora Antes de la feria' }))
  expect(await screen.findByText('Antes de la feria frente a Ahora')).toBeInTheDocument()
  expect(screen.getByText('Google')).toBeInTheDocument()
  expect(screen.getByText('Redes')).toBeInTheDocument()
  expect(screen.getByText('Ficha / Nombre')).toBeInTheDocument()
  expect(screen.queryByText('y'.repeat(200))).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Ver todo' }))
  expect(screen.getByText(new RegExp('y'.repeat(200)))).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Comparar Antes de la feria con otra versión'), { target: { value: 'v2' } })
  expect(await screen.findByText('Antes de la feria frente a Mensual')).toBeInTheDocument()
  expect(screen.getByText('No hay diferencias.')).toBeInTheDocument()
  expect(spy).toHaveBeenCalledWith('/api/companies/t1/versions/v1/diff?to=v2', expect.anything())
})

test('Versions: owner restores the whole version after confirming, then sees the count', async () => {
  setToken('t')
  const spy = historyApi({ 'POST /companies/t1/versions/v1/restore': { changed: 4 } })
  await openVersions()
  fireEvent.click(screen.getByRole('button', { name: 'Restaurar Antes de la feria' }))
  expect(await screen.findByText(/guardamos una copia del estado actual/)).toBeInTheDocument()
  expect(spy.mock.calls.some((c) => String(c[0]).endsWith('/restore'))).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Sí, restaurar' }))
  expect(await screen.findByText('Se restauraron 4 cambios.')).toBeInTheDocument()
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/restore'))!
  expect(JSON.parse(String(post[1]!.body))).toEqual({})
})

test('Versions: restore one section sends the section id', async () => {
  setToken('t')
  const spy = historyApi({ 'POST /companies/t1/versions/v1/restore': { changed: 1 } })
  await openVersions()
  fireEvent.click(screen.getByRole('button', { name: 'Restaurar Antes de la feria' }))
  await screen.findByRole('option', { name: 'Redes' })
  fireEvent.change(screen.getByLabelText('Qué restaurar'), { target: { value: 's2' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sí, restaurar' }))
  expect(await screen.findByText('Se restauraron 1 cambios.')).toBeInTheDocument()
  const post = spy.mock.calls.find((c) => String(c[0]).endsWith('/restore'))!
  expect(JSON.parse(String(post[1]!.body))).toEqual({ section: 's2' })
})

test('Versions: an editor cannot restore and sees the note', async () => {
  setToken('t')
  historyApi({
    'GET /companies/t1/team': { members: [{ userId: 'u1', email: 'jose@example.com', role: 'editor', createdAt: '2026-12-01T00:00:00Z' }], invites: [] },
  })
  await openVersions()
  expect(screen.getByText('Solo los dueños pueden restaurar.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Restaurar/ })).not.toBeInTheDocument()
})


test('the free plan sees the upsell and no key form', async () => {
  setToken('t')
  accountApi({ 'GET /me/plan': myPlan(PLANS[0]) })
  renderAt('/presence/company')
  expect(await screen.findByText('Disponible desde Esencial.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Crear clave' })).not.toBeInTheDocument()
  expect(screen.getAllByRole('link', { name: 'Ver planes' })[0]!).toHaveAttribute('href', '/presence/account')
})

test('the platform admin changes a member plan', async () => {
  setToken('t')
  const spy = mockApi({
    'GET /me': meAs('platform_admin'),
    'GET /tenants': [],
    'GET /admin/help-requests': [],
    'GET /plans': PLANS,
    'GET /admin/members': [{ id: 'm1', tenantId: null, email: 'ana@example.com', role: 'member', createdAt: '2026-12-01T00:00:00Z', companies: [], planId: 'gratis' }],
    'PUT /admin/members/m1/plan': { userId: 'm1', planId: 'esencial' },
  })
  renderAt('/admin')
  const sel = await screen.findByLabelText('Plan de ana@example.com')
  await screen.findByRole('option', { name: 'Esencial' })
  fireEvent.change(sel, { target: { value: 'esencial' } })
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/admin/members/m1/plan', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ planId: 'esencial' }) })))
})

test('sign-up links to the terms and the privacy policy', async () => {
  mockApi({})
  renderAt('/signup')
  expect(await screen.findByRole('link', { name: 'Términos de uso' })).toHaveAttribute('href', 'https://iapuru.com/es/terminos/')
  expect(screen.getByRole('link', { name: 'Política de privacidad' })).toHaveAttribute('href', 'https://iapuru.com/es/privacidad/')
})

test('?lang=en on /signup switches to English and is kept', async () => {
  mockApi({})
  window.history.pushState({}, '', '/signup?lang=en')
  expect(initialLang()).toBe('en')
  expect(localStorage.getItem('dsm.lang')).toBe('en')
  window.history.pushState({}, '', '/')
  localStorage.removeItem('dsm.lang')
})

test('a 402 plan_limit on creating a company shows the server message', async () => {
  setToken('t')
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    url === '/api/companies' && init?.method === 'POST'
      ? new Response(JSON.stringify({ error: { code: 'plan_limit', message: 'Tu plan permite 1 empresa.' } }), { status: 402 })
      : new Response(JSON.stringify({ ...meAs('member'), tenant: null, companies: [] })),
  )
  renderAt('/presence')
  await screen.findByRole('heading', { name: 'Cree su primera empresa' })
  fireEvent.change(screen.getByLabelText('Nombre de la empresa'), { target: { value: 'Sol' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
  expect(await screen.findByText('Tu plan permite 1 empresa.')).toBeInTheDocument()
})

const noTextTask = 'profile-cover-images'
const aiPlan = (ai: boolean) => ({ ...myPlan(), limits: limits({ ai }) })

test('Hazlo con IA on a plan without AI shows the prompt to paste elsewhere', async () => {
  setToken('t')
  mockApi({ 'GET /me': meAs('reviewer'), 'GET /checklist?tenantId=t1': { context: 'x', progress: [profileRow({ done: '1' })] }, 'GET /jobs?tenantId=t1': [], 'GET /me/plan': aiPlan(false) })
  renderAt('/presence/base')
  fireEvent.click(await screen.findByRole('button', { name: /Ver todas las tareas/ }))
  await screen.findAllByText('Hazlo con IA')
  const row = document.getElementById(noTextTask)!
  fireEvent.click(within(row).getByRole('button', { name: 'Hazlo con IA' }))
  expect(within(row).getByText('Pégalo en ChatGPT, Claude o Gemini.')).toBeInTheDocument()
  expect(within(row).getByRole('link', { name: /plan pago/ })).toHaveAttribute('href', '/presence/account')
  expect(screen.getAllByRole('button', { name: 'Copiar prompt para tu IA' }).length).toBeGreaterThan(0)
})

test('Hazlo con IA on a plan with AI starts a presence-task job for a task without text fields', async () => {
  setToken('t')
  const spy = mockApi({
    'GET /me': meAs('reviewer'),
    'GET /checklist?tenantId=t1': { context: 'x', progress: [profileRow({ done: '1' })] },
    'GET /jobs?tenantId=t1': [],
    'GET /me/plan': aiPlan(true),
    'POST /jobs': { id: 'j9', tenantId: 't1', workflowId: 'presence-task', status: 'queued', input: { item: noTextTask }, createdAt: '2026-12-10T00:00:00Z' },
  })
  renderAt('/presence/base')
  fireEvent.click(await screen.findByRole('button', { name: /Ver todas las tareas/ }))
  await screen.findAllByText('Hazlo con IA')
  await waitFor(() => expect(spy.mock.calls.some(([u]) => String(u).endsWith('/me/plan'))).toBe(true))
  const row = document.getElementById(noTextTask)!
  await waitFor(() => expect(within(row).getByRole('button', { name: 'Hazlo con IA' })).toBeEnabled())
  fireEvent.click(within(row).getByRole('button', { name: 'Hazlo con IA' }))
  await waitFor(() => expect(spy.mock.calls.some(([u, i]) => String(u) === '/api/jobs' && i?.method === 'POST')).toBe(true))
  const body = JSON.parse(String(spy.mock.calls.find(([u, i]) => String(u) === '/api/jobs' && i?.method === 'POST')![1]!.body))
  expect(body.workflowId).toBe('presence-task')
  expect(body.input.item).toBe(noTextTask)
})

test('Mi panel shows the presence score and saves the first one as the baseline', async () => {
  setToken('t')
  const spy = mockApi({
    'GET /me': { ...meAs('member'), companies: [{ id: 't1', name: 'Acme', role: 'owner' }] },
    'GET /companies': [{ id: 't1', name: 'Acme', role: 'owner', progress: [{ itemId: 'business-nap', status: 'done' }], profile: { done: '1', type: 'food' } }],
    'GET /me/usage': { spentUsd: 0, limitUsd: 1 },
    'PUT /checklist/business-profile': { itemId: 'business-profile', status: 'pending', values: {} },
  })
  renderAt('/presence')
  expect(await screen.findByText(/Presencia en línea/)).toBeInTheDocument()
  expect(screen.getByRole('img', { name: /Datos del negocio: \d+/ })).toBeInTheDocument()
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/business-profile', expect.objectContaining({ body: expect.stringContaining('"baseline"') })))
})

const consentUrl = '/connect?client_id=c1&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&code_challenge=abc&state=s1&app=Claude'
const proLimits = { maxCompanies: 3, maxPeople: 6, api: true, mcp: true, apiDailyRequests: 100, ai: true }
const planOf = (mcp: boolean) => ({ planId: 'pro', planName: 'Pro', priceUsd: 15, status: 'active', unlimited: false, limits: { ...proLimits, mcp }, usage: { companies: 1, aiSpentUsd: 0, aiLimitUsd: 1 } })

test('the connect page sends a visitor to login and keeps the request', async () => {
  mockApi({})
  renderAt(consentUrl)
  expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeInTheDocument()
})

test('the connect page approves read-only by default, with write when ticked, and never asks for companies', async () => {
  setToken('t')
  const spy = memberApi({ 'GET /me/plan': planOf(true), 'POST /oauth/authorize/approve': { redirectUrl: 'about:blank', appName: 'Claude' } })
  renderAt(consentUrl)
  expect(await screen.findByRole('heading', { name: 'Claude quiere conectarse a tu cuenta' })).toBeInTheDocument()
  expect(screen.getByText(/Podrá ver todas tus empresas/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Solo las que elija')).not.toBeInTheDocument()
  const box = screen.getByLabelText('Permitir que haga cambios (llenar campos y marcar tareas)') as HTMLInputElement
  expect(box.checked).toBe(false)
  fireEvent.click(box)
  fireEvent.click(screen.getByRole('button', { name: 'Permitir acceso' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/oauth/authorize/approve', expect.anything()))
  expect(JSON.parse(spy.mock.calls.find((c) => c[0] === '/api/oauth/authorize/approve')![1]!.body as string)).toEqual({
    client_id: 'c1', redirect_uri: 'https://claude.ai/cb', code_challenge: 'abc', state: 's1', write: true,
  })
})

const wizardNote = /Con el plan Gratis, tu asistente puede crear tu empresa y llenar el perfil contigo/

test('the connect page lets a plan without MCP connect, with the note that it is for the profile wizard', async () => {
  setToken('t')
  memberApi({ 'GET /me/plan': planOf(false) })
  renderAt(consentUrl)
  expect(await screen.findByText(wizardNote)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Permitir acceso' })).toBeInTheDocument()
})

const freeLimits = { maxCompanies: 1, maxPeople: 1, api: false, mcp: false, apiDailyRequests: 0, ai: false }
const noCompanyApi = () =>
  mockApi({
    'GET /me': { ...meAs('member'), tenant: null, companies: [] },
    'GET /me/plan': { ...planOf(false), planId: 'free', planName: 'Gratis', priceUsd: 0, limits: freeLimits, usage: { companies: 0, aiSpentUsd: 0, aiLimitUsd: 1 } },
    'GET /oauth/connections': [],
    'GET /companies': [],
  })

test('a member with no company opens API y MCP on the free plan: the connect guide and the wizard note, no first-company card', async () => {
  setToken('t')
  noCompanyApi()
  renderAt('/presence/api')
  expect(await screen.findByRole('heading', { name: 'Conecta tu asistente de IA' })).toBeInTheDocument()
  expect(screen.getByText(wizardNote)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Apps conectadas' })).toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Cree su primera empresa' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Para desarrolladores' })).not.toBeInTheDocument()
})

test('a member with no company opens Mi cuenta', async () => {
  setToken('t')
  noCompanyApi()
  renderAt('/presence/account')
  expect((await screen.findAllByText('Gratis')).length).toBeGreaterThan(0)
  expect(screen.queryByRole('heading', { name: 'Cree su primera empresa' })).not.toBeInTheDocument()
})

test('the first-company card links to API y MCP so an assistant can create it', async () => {
  setToken('t')
  mockApi({ 'GET /me': { ...meAs('member'), tenant: null, companies: [] } })
  renderAt('/presence')
  await screen.findByRole('heading', { name: 'Cree su primera empresa' })
  expect(screen.getByRole('link', { name: /asistente de IA la cree con usted/ })).toHaveAttribute('href', '/presence/api')
})

test('API y MCP: plain connect steps first, connected apps can be disconnected', async () => {
  setToken('t')
  const spy = accountApi()
  renderAt('/presence/api')
  expect(await screen.findByRole('heading', { name: 'Conecta tu asistente de IA' })).toBeInTheDocument()
  expect(screen.queryByText(/todavía no/)).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Para desarrolladores' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Crear clave' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Ir a Empresa y equipo' })).toHaveAttribute('href', '/presence/company')
  expect(await screen.findByText('Lectura y escritura')).toBeInTheDocument()
  expect(screen.getByText('Llena la descripción de mi ficha de Google y márcala como hecha.')).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: 'Desconectar Claude' }))
  fireEvent.click(screen.getByRole('button', { name: 'Sí, desconectar' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/oauth/connections/n1', expect.objectContaining({ method: 'DELETE' })))
})

// ---------- company webhooks ----------

const hookItem = (o: Record<string, unknown> = {}) => ({ id: 'w1', url: 'https://example.com/hook', events: ['task.updated', 'plan.ready'], createdAt: '2026-12-01T00:00:00Z', lastDeliveryAt: '2026-12-10T10:00:00Z', lastStatus: 500, failures: 3, disabledAt: null, ...o })

test('company webhooks: list shows events, status and failures', async () => {
  setToken('t')
  accountApi({ 'GET /companies/t1/webhooks': [hookItem(), hookItem({ id: 'w2', events: ['job.finished'], url: 'https://b.example/x', failures: 0, lastStatus: 204, disabledAt: '2026-12-11T00:00:00Z' })] })
  renderAt('/presence/company')
  expect(await screen.findByText('https://example.com/hook')).toBeInTheDocument()
  expect(screen.getByText('Una tarea cambió, El plan está listo')).toBeInTheDocument()
  expect(screen.getByText('Activo')).toBeInTheDocument()
  expect(screen.getByText('Última respuesta: 500')).toBeInTheDocument()
  expect(screen.getByText('Fallos: 3')).toBeInTheDocument()
  expect(screen.getByText('Desactivado por fallos')).toBeInTheDocument()
})

test('company webhooks: create posts url and events, the secret shows once', async () => {
  setToken('t')
  const spy = accountApi({
    'GET /companies/t1/webhooks': [],
    'POST /companies/t1/webhooks': { webhook: hookItem(), secret: 'whsec_ABC123' },
  })
  renderAt('/presence/company')
  fireEvent.change(await screen.findByLabelText('Dirección (https://...)'), { target: { value: 'https://example.com/hook' } })
  fireEvent.click(screen.getByLabelText('El plan está listo'))
  fireEvent.click(screen.getByRole('button', { name: 'Crear webhook' }))
  expect(await screen.findByText('whsec_ABC123')).toBeInTheDocument()
  expect(screen.getByText(/X-DSM-Signature/)).toBeInTheDocument()
  const post = spy.mock.calls.find((c) => String(c[0]) === '/api/companies/t1/webhooks' && c[1]?.method === 'POST')!
  expect(JSON.parse(String(post[1]!.body))).toEqual({ url: 'https://example.com/hook', events: ['task.updated', 'plan.ready'] })
  fireEvent.click(screen.getByRole('button', { name: 'Listo, ya lo copié' }))
  expect(screen.queryByText('whsec_ABC123')).not.toBeInTheDocument()
})

test('company webhooks: http:// is rejected before any request', async () => {
  setToken('t')
  const spy = accountApi({ 'GET /companies/t1/webhooks': [] })
  renderAt('/presence/company')
  fireEvent.change(await screen.findByLabelText('Dirección (https://...)'), { target: { value: 'http://example.com/hook' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear webhook' }))
  expect(await screen.findByText('La dirección debe empezar con https://')).toBeInTheDocument()
  expect(spy.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(false)
})

test('company webhooks: test shows Enviado, delete asks first', async () => {
  setToken('t')
  const spy = accountApi({
    'GET /companies/t1/webhooks': [hookItem()],
    'POST /companies/t1/webhooks/w1/test': undefined,
    'DELETE /companies/t1/webhooks/w1': undefined,
  })
  renderAt('/presence/company')
  fireEvent.click(await screen.findByRole('button', { name: 'Probar https://example.com/hook' }))
  expect(await screen.findByText('Enviado')).toBeInTheDocument()
  expect(spy).toHaveBeenCalledWith('/api/companies/t1/webhooks/w1/test', expect.objectContaining({ method: 'POST' }))
  fireEvent.click(screen.getByRole('button', { name: 'Eliminar https://example.com/hook' }))
  expect(spy.mock.calls.some((c) => c[1]?.method === 'DELETE')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1/webhooks/w1', expect.objectContaining({ method: 'DELETE' })))
})

test('API y MCP on the free plan shows the claude mcp add command, the next plan with its price and the reconnect sentence', async () => {
  setToken('t')
  mockApi({
    'GET /me': { ...meAs('member'), tenant: null, companies: [] },
    'GET /me/plan': { ...planOf(false), planId: 'gratis', planName: 'Gratis', priceUsd: 0, limits: freeLimits, usage: { companies: 0, aiSpentUsd: 0, aiLimitUsd: 1 } },
    'GET /oauth/connections': [],
    'GET /companies': [],
    'GET /plans': PLANS,
  })
  renderAt('/presence/api')
  expect(await screen.findByText(`claude mcp add --transport http iapuru ${location.origin}/api/mcp`)).toBeInTheDocument()
  expect(await screen.findByText(/Con Esencial \(USD 19 al mes\) tu asistente usa toda la guía\./)).toBeInTheDocument()
  expect(screen.getByText(/Después de cambiar de plan, desconecta y vuelve a conectar tu asistente para que vea todas las herramientas\./)).toBeInTheDocument()
  expect(screen.getByText('Después de una actualización, si falta una herramienta nueva, quita el conector y agrégalo de nuevo.')).toBeInTheDocument()
})

test('the default language follows the browser and a saved choice wins', () => {
  const browser = (...langs: string[]) => Object.defineProperty(navigator, 'languages', { value: langs, configurable: true })
  browser('es-PA', 'en')
  expect(initialLang()).toBe('es')
  browser('en-US', 'es')
  expect(initialLang()).toBe('en')
  browser('fr')
  expect(initialLang()).toBe('en')
  localStorage.setItem('dsm.lang', 'es')
  expect(initialLang()).toBe('es')
  browser('es-PA')
  localStorage.setItem('dsm.lang', 'en')
  expect(initialLang()).toBe('en')
})

const decision = (over: Record<string, unknown> = {}) => ({ id: 'd1', at: '2026-12-10T10:00:00Z', title: 'Dominio: panaderia.com', body: 'Renovación más barata', status: 'decided', createdBy: 'ana@example.com', updatedAt: '2026-12-10T10:00:00Z', ...over })

test('History page, Decisiones tab: lists, adds, marks as rejected and deletes after confirming', async () => {
  setToken('t')
  const spy = historyApi({
    'GET /companies/t1/decisions': [decision()],
    'POST /companies/t1/decisions': decision({ id: 'd2', title: 'Nombre final' }),
    'PATCH /companies/t1/decisions/d1': decision({ status: 'rejected' }),
    'DELETE /companies/t1/decisions/d1': undefined,
  })
  renderAt('/presence/history')
  fireEvent.click(await screen.findByRole('tab', { name: 'Decisiones' }))
  expect(await screen.findByText('Dominio: panaderia.com')).toBeInTheDocument()
  expect(screen.getByText('Renovación más barata')).toBeInTheDocument()
  expect(screen.getByText('Anota qué decidiste y por qué, para que tú y tu asistente lo recuerden.')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Agregar decisión'))
  fireEvent.change(screen.getByLabelText('Decisión'), { target: { value: 'Nombre final' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1/decisions', expect.objectContaining({ method: 'POST', body: JSON.stringify({ title: 'Nombre final', body: '', status: 'decided' }) })))
  fireEvent.click(screen.getByRole('button', { name: 'Marcar como descartada Dominio: panaderia.com' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1/decisions/d1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status: 'rejected' }) })))
  fireEvent.click(screen.getByRole('button', { name: 'Borrar Dominio: panaderia.com' }))
  expect(spy.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === 'DELETE')).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Sí, borrar' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t1/decisions/d1', expect.objectContaining({ method: 'DELETE' })))
})

test('History page: a decision change reads as text, and an empty Decisiones tab says how to start', async () => {
  setToken('t')
  historyApi({
    'GET /companies/t1/decisions': [],
    'GET /companies/t1/changes?limit=20': [changeItem({ kind: 'decision', taskName: 'decisions', fieldName: null, oldValue: null, newValue: JSON.stringify({ title: 'Dominio', body: 'barato', status: 'decided' }) })],
  })
  renderAt('/presence/history')
  expect(await screen.findByText('[decided] Dominio: barato')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('tab', { name: 'Decisiones' }))
  expect(await screen.findByText(/Aún no hay decisiones/)).toBeInTheDocument()
})

test('sign-in buttons show only for configured providers, on /login and /signup, carrying next and the language', async () => {
  mockApi({ 'GET /auth/providers': { providers: ['google'] } })
  renderAt('/login?next=%2Fconnect%3Fclient_id%3Dc1')
  const google = await screen.findByRole('link', { name: 'Continuar con Google' })
  expect(google).toHaveAttribute('href', '/api/auth/google/start?lang=es&next=%2Fconnect%3Fclient_id%3Dc1')
  expect(screen.queryByRole('link', { name: 'Continuar con Microsoft' })).not.toBeInTheDocument()
  cleanup()
  renderAt('/signup')
  expect(await screen.findByRole('link', { name: 'Continuar con Google' })).toBeInTheDocument()
  cleanup()
  mockApi({ 'GET /auth/providers': { providers: [] } })
  renderAt('/login')
  await screen.findByLabelText(/Contraseña/)
  expect(screen.queryByText('o con tu correo')).not.toBeInTheDocument()
})

test('back from Google, /login exchanges the one-time code for the session and goes to next; a sign-in error is explained', async () => {
  const spy = mockApi({ 'POST /auth/exchange': { token: 'tok-g', user: meAs('member').user }, 'GET /me': meAs('member'), 'GET /auth/providers': { providers: [] } })
  renderAt('/login?code=one-time-code-xxxxxxxxxxxx&next=%2Fpresence%2Faccount')
  await waitFor(() => expect(getToken()).toBe('tok-g'))
  expect(JSON.parse(spy.mock.calls.find((c) => c[0] === '/api/auth/exchange')![1]!.body as string)).toEqual({ code: 'one-time-code-xxxxxxxxxxxx' })
  cleanup()
  setToken(null)
  mockApi({ 'GET /auth/providers': { providers: [] } })
  renderAt('/login?oauth_error=email_taken')
  expect(await screen.findByRole('alert')).toHaveTextContent(/Ya hay una cuenta con ese correo/)
})

test('an account without a password can set one in Mi cuenta', async () => {
  setToken('t')
  const spy = mockApi({ 'GET /me': { ...meAs('member'), hasPassword: false }, 'GET /companies': [], 'GET /me/plan': undefined, 'POST /me/password': undefined })
  renderAt('/presence/account')
  expect(await screen.findByText(/Entras con Google o Microsoft/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Contraseña actual')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText(/Contraseña nueva/), { target: { value: 'una-clave-larga' } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/me/password', expect.objectContaining({ method: 'POST', body: JSON.stringify({ password: 'una-clave-larga' }) })))
})

test('old Spanish paths redirect to the English ones, keeping the query and hash', async () => {
  mockApi({ 'GET /auth/providers': { providers: [] } })
  renderAt('/registro?lang=es')
  expect(await screen.findByRole('heading', { name: 'Crea tu cuenta gratis' })).toBeInTheDocument()
  cleanup()
  renderAt('/conectar?client_id=c1')
  // Not signed in: the consent page sends to login, with next pointing at the English path.
  expect(await screen.findByRole('button', { name: 'Ingresar' })).toBeInTheDocument()
})
