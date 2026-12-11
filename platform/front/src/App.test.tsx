import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { getToken, setToken } from './api/client.ts'
import type { JobDetail, SocialPostsOutput } from './api/types.ts'
import { todayPa } from './format.ts'
import { localizeFields } from './logic.ts'
import { meAs, mockApi, renderAt } from './test-utils.tsx'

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
const profileRow = (values: Record<string, string>) => ({ itemId: 'perfil-negocio', status: 'pending', note: null, values, updatedBy: null, updatedAt: '2026-12-01T00:00:00Z' })
const navNames = () => within(screen.getByRole('navigation', { name: 'Principal' })).getAllByRole('link').map((a) => a.textContent)

test('without a session, private pages redirect to login', async () => {
  mockApi({})
  renderAt('/trabajos')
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
  renderAt('/presencia')
  await screen.findByRole('navigation', { name: 'Principal' })
  expect(navNames()).toEqual(['Mi plan', 'Kit de marca', 'Base del negocio', 'Sitio y medición', 'Buscadores y mapas', 'Redes sociales', 'Publicidad y operación', 'Automatización'])
  const areas = within(screen.getByRole('navigation', { name: 'Áreas' }))
  expect(areas.getByRole('link', { name: 'Presencia digital' })).toHaveAttribute('aria-current', 'page')
  expect(areas.getByRole('link', { name: 'Marketing' })).toHaveAttribute('href', '/')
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
  renderAt('/costos')
  await screen.findByRole('navigation', { name: 'Principal' })
  expect(navNames()[0]).toBe('Mi plan')
  expect(navNames()).not.toContain('Costos')
  expect(screen.queryByRole('navigation', { name: 'Áreas' })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Empresa'), { target: { value: 't2' } })
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/companies/t2/switch', expect.objectContaining({ method: 'POST' })))
  await waitFor(() => expect(getToken()).toBe('tok-t2'))
})

test('a member with no company is asked to create one', async () => {
  setToken('t')
  const spy = mockApi({ 'GET /me': { ...meAs('member'), tenant: null, companies: [] }, 'POST /companies': { company: { id: 't9', name: 'Sol' }, token: 'tok-t9' } })
  renderAt('/presencia')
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
  expect(within(screen.getByRole('navigation', { name: 'Áreas' })).getByRole('link', { name: 'Administración' })).toHaveAttribute('aria-current', 'page')
  fireEvent.change(screen.getByLabelText('Correo'), { target: { value: 'bo@example.com' } })
  fireEvent.change(screen.getByLabelText('Contraseña inicial'), { target: { value: 'una-clave-larga' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear usuario' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/admin/members', expect.objectContaining({ method: 'POST' })))
})

test('a step opens a dialog with its detail and moves to the next one', async () => {
  setToken('t')
  mockApi({ 'GET /me': meAs('reviewer'), 'GET /checklist?tenantId=t1': { context: 'x', progress: [profileRow({ done: '1' })] }, 'GET /jobs?tenantId=t1': [] })
  renderAt('/presencia/base')
  await screen.findAllByText('Datos legales del negocio')
  const steps = within(document.getElementById('identidad-legal')!).getByText('Pasos').parentElement!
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
  renderAt('/presencia/base')
  await screen.findAllByText('Logo y sus variantes')
  const input = within(document.getElementById('logo-variantes')!).getByLabelText('Isotipo cuadrado')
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
  renderAt('/presencia/kit')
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
  renderAt('/trabajos/j1')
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
  renderAt('/trabajos/j1')
  fireEvent.click(await screen.findByRole('button', { name: 'Aprobar' }))
  await waitFor(() =>
    expect(spy).toHaveBeenCalledWith('/api/jobs/j1/steps/approve/decision', expect.objectContaining({ body: '{"decision":"approve"}' })),
  )
})

test('approval: rejecting needs a comment', async () => {
  setToken('t')
  const spy = mockApi({ 'GET /me': meAs('reviewer'), 'GET /jobs/j1': detail, 'POST /jobs/j1/steps/approve/decision': {} })
  renderAt('/trabajos/j1')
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
  renderAt('/clientes')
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
    'PUT /checklist/perfil-negocio': profileRow({}),
    'PUT /checklist/context': { context: 'Panadería de masa madre en Bella Vista.' },
  })
  renderAt('/presencia')
  fireEvent.click(await screen.findByRole('button', { name: 'No tengo sitio' }))
  // The business's own words and documents come next; the text is the business context the AI reads.
  expect(screen.getByText(/PDF, Word, PowerPoint o texto/)).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('¿Algo más que debamos saber?'), { target: { value: 'Panadería de masa madre en Bella Vista.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/context', expect.objectContaining({ body: expect.stringContaining('masa madre') })))
  fireEvent.click(screen.getByRole('button', { name: /Vendemos en persona/ }))
  // A local business is asked how it serves in person, not what it sells online.
  fireEvent.click(screen.getByRole('button', { name: /Los clientes vienen a mi local/ }))
  for (let i = 0; i < 7; i++) fireEvent.click(screen.getByRole('button', { name: 'No sé' }))
  expect(screen.getByRole('checkbox', { name: 'WhatsApp' })).toBeChecked()
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/perfil-negocio', expect.objectContaining({ method: 'PUT' })))
  const body = JSON.parse(spy.mock.calls.find((c) => c[0] === '/api/checklist/perfil-negocio')![1]!.body as string)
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
    'PUT /checklist/perfil-negocio': profileRow({}),
  })
  renderAt('/presencia/local')
  const aside = await screen.findAllByText(/No aplica a tu negocio/)
  expect(aside.length).toBeGreaterThan(0)
  expect(screen.queryByRole('checkbox', { name: /Cuenta de Google de la empresa/ })).not.toBeInTheDocument()
  expect(screen.getAllByText('Porque no atiendes en persona.').length).toBeGreaterThan(0)
  const row = document.getElementById('google-cuenta')!
  fireEvent.click(within(row).getByRole('button', { name: 'Sí aplica' }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/perfil-negocio', expect.objectContaining({ body: expect.stringContaining('"force":"google-cuenta"') })))
})

test('a member sees each company with its progress in Mi cuenta, opens one and creates a new one into the wizard', async () => {
  setToken('t')
  const companies = [{ id: 't1', name: 'Acme' }, { id: 't2', name: 'Panadería Sol' }]
  const spy = mockApi({
    'GET /me': { ...meAs('member'), companies },
    'GET /companies': [
      { id: 't1', name: 'Acme', progress: [{ itemId: 'spf', status: 'done' }, profileRow({ done: '1', model: 'online' })], profile: { done: '1', model: 'online' } },
      { id: 't2', name: 'Panadería Sol', progress: [], profile: {} },
    ],
    'POST /companies/t2/switch': { token: 'tok-t2' },
    'POST /companies': { company: { id: 't3', name: 'Café Luna' }, token: 'tok-t3' },
    'GET /checklist?tenantId=t1': { context: '', progress: [] },
  })
  renderAt('/presencia/cuenta')
  expect(await screen.findByText('Abierta ahora')).toBeInTheDocument()
  expect(screen.getByText('Somos 100% en línea')).toBeInTheDocument()
  expect(screen.getByText('Perfil del negocio sin completar')).toBeInTheDocument()
  expect(screen.getAllByText(/^1 de \d+ tareas listas$/)).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
  await waitFor(() => expect(getToken()).toBe('tok-t2'))
  cleanup()
  setToken('t')
  renderAt('/presencia/cuenta')
  fireEvent.change(await screen.findByLabelText('Nombre de la empresa'), { target: { value: 'Café Luna' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
  await waitFor(() => expect(getToken()).toBe('tok-t3'))
  expect(spy).toHaveBeenCalledWith('/api/companies', expect.objectContaining({ method: 'POST' }))
  expect(await screen.findByRole('button', { name: 'No tengo sitio' })).toBeInTheDocument()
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
    'PUT /checklist/meta-instagram-perfil': profileRow({}),
    ...Object.fromEntries(['gbp-datos-principales', 'meta-facebook-informacion', 'linkedin-pagina', 'tiktok-perfil', 'apple-business', 'nap-canonico', 'canales-contacto', 'dominio-propio', 'datos-estructurados-negocio', 'arquitectura-paginas'].map((i) => [`PUT /checklist/${i}`, profileRow({})])),
  })
  renderAt('/presencia/perfil')
  fireEvent.change(await screen.findByLabelText('¿Tienes sitio web?'), { target: { value: 'sol.example' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
  expect(await screen.findByText(/Leímos 2 páginas de tu web\. Encontramos: Instagram, hola@sol\.example, \+5072223333\./)).toBeInTheDocument()
  const ig = spy.mock.calls.find((c) => c[0] === '/api/checklist/meta-instagram-perfil')!
  expect(JSON.parse(ig[1]!.body as string).values).toEqual({ username: 'sol' })
  fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
  for (let i = 0; i < 9; i++) fireEvent.click(screen.getByRole('button', { name: 'No sé' }))
  expect(screen.getByRole('checkbox', { name: 'Instagram' })).toBeChecked()
})

test('documents uploaded in the wizard show how much text was read from each', async () => {
  setToken('t')
  const file = (id: string, name: string, chars: number | null) => ({ id, itemId: 'perfil-negocio', fieldId: 'documentos', name, mime: 'application/pdf', size: 10, createdAt: '2026-12-11T00:00:00Z', chars })
  mockApi({
    'GET /me': meAs('reviewer'),
    'GET /checklist?tenantId=t1': { context: '', progress: [], files: [file('a', 'menu.pdf', 1234), file('b', 'escaneo.pdf', 0), file('c', 'roto.pdf', null)] },
  })
  renderAt('/presencia/perfil')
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
    { titulo: 'Que te encuentren', objetivo: 'Aparecer en Maps.', tareas: [{ id: 'google-cuenta', motivo: 'Es la base del perfil en Google.' }, { id: 'no-existe', motivo: 'x' }] },
    { titulo: 'Que te escriban', objetivo: 'Recibir mensajes.', tareas: [{ id: 'spf', motivo: 'Para que tus correos no lleguen a spam.' }] },
  ],
  faltantes: [{ dato: 'Horario', motivo: 'Para el perfil de Google.' }],
}
const withPlan = (progress: unknown[] = []) => ({
  'GET /me': meAs('reviewer'),
  'GET /checklist?tenantId=t1': { context: 'x', progress: [profileRow({ done: '1' }), ...progress] },
  'GET /jobs?tenantId=t1': [planJob],
  'GET /jobs/p1': { job: planJob, steps: [{ stepId: 'write', status: 'succeeded', output: planOutput }] },
  'PUT /checklist/perfil-negocio': profileRow({}),
})

test('the company home shows the AI plan: next steps, the summary, the stages with links and the missing data', async () => {
  setToken('t')
  mockApi(withPlan([{ itemId: 'spf', status: 'done', note: null, values: {}, updatedBy: null, updatedAt: '' }]))
  renderAt('/presencia')
  expect(await screen.findByText('Ahora te toca')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Acme' })).toBeInTheDocument()
  expect(screen.getByText('1 de 2 tareas de tu plan')).toBeInTheDocument()
  expect(screen.getByText('La Espiga tiene web pero no aparece en Google Maps.')).toBeInTheDocument()
  const next = screen.getAllByRole('link', { name: /Cuenta de Google de la empresa/ })
  expect(next[0]).toHaveAttribute('href', '/presencia/local#google-cuenta')
  expect(screen.queryByText('no-existe')).not.toBeInTheDocument()
  expect(screen.getByText('Horario')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Rehacer el plan/ })).toBeInTheDocument()
})

test('without a plan the home offers one, and asking sends the profile and the catalogue of tasks', async () => {
  setToken('t')
  const spy = mockApi({ ...withPlan(), 'GET /jobs?tenantId=t1': [], 'POST /checklist/plan': { ...planJob, status: 'queued' } })
  renderAt('/presencia')
  fireEvent.click(await screen.findByRole('button', { name: /Crear mi plan con IA/ }))
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/plan', expect.objectContaining({ method: 'POST' })))
  const body = JSON.parse(spy.mock.calls.find((c) => c[0] === '/api/checklist/plan')![1]!.body as string)
  expect(body.tareas).toMatch(/^identidad-legal \| Negocio .* \| pending$/m)
})

test('a plan held by the AI spending limit says why instead of spinning', async () => {
  setToken('t')
  const held = { ...planJob, status: 'waiting_budget', error: 'Límite de IA por usuario: gastado 1.00 USD' }
  mockApi({ ...withPlan(), 'GET /jobs?tenantId=t1': [held] })
  renderAt('/presencia')
  expect(await screen.findByText(/Límite de IA por usuario/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Crear mi plan con IA/ })).not.toBeInTheDocument()
})

test('a group page shows only the plan; the rest is one click away and can be added to the plan', async () => {
  setToken('t')
  const spy = mockApi(withPlan())
  renderAt('/presencia/local')
  await screen.findByRole('checkbox', { name: /Cuenta de Google de la empresa/ })
  expect(screen.queryByRole('checkbox', { name: /Perfil de Empresa en Google/ })).not.toBeInTheDocument()
  expect(screen.getByText(/Por qué está en tu plan/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Ver todas las tareas/ }))
  const more = await screen.findAllByRole('button', { name: /Agregar a mi plan/ })
  fireEvent.click(more[0]!)
  await waitFor(() => expect(spy).toHaveBeenCalledWith('/api/checklist/perfil-negocio', expect.objectContaining({ body: expect.stringContaining('"plan-add"') })))
})
