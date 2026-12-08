import { afterEach, expect, test, vi } from 'vitest'
import { api, ApiError, getToken, qs, setToken } from './client.ts'

afterEach(() => {
  vi.unstubAllGlobals()
  setToken(null)
})

const reply = (body: unknown, status = 200) => vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }))

test('sends the bearer token and a JSON body under /api', async () => {
  setToken('tok')
  const spy = reply({ id: 'j1' })
  vi.stubGlobal('fetch', spy)
  const job = await api.createJob({ tenantId: 't1', workflowId: 'social-post', input: { tema: 'x' } })
  expect(job.id).toBe('j1')
  expect(spy).toHaveBeenCalledWith('/api/jobs', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer tok' },
    body: '{"tenantId":"t1","workflowId":"social-post","input":{"tema":"x"}}',
  })
})

test('builds query strings from defined values only and encodes path params', async () => {
  const spy = reply([])
  vi.stubGlobal('fetch', spy)
  await api.jobs({ tenantId: 't 1', status: '' })
  await api.costs({ groupBy: 'model', from: '2026-12-01' })
  await api.decide('j/1', 'approve', { decision: 'approve' })
  await api.updateLead('l1', { status: 'won' })
  expect(spy.mock.calls.map((c) => [(c as unknown[])[0], ((c as unknown[])[1] as RequestInit).method])).toEqual([
    ['/api/jobs?tenantId=t+1', 'GET'],
    ['/api/costs?groupBy=model&from=2026-12-01', 'GET'],
    ['/api/jobs/j%2F1/steps/approve/decision', 'POST'],
    ['/api/leads/l1', 'PATCH'],
  ])
  expect(qs({})).toBe('')
})

test('throws ApiError with the backend code and message', async () => {
  vi.stubGlobal('fetch', reply({ error: { code: 'over_budget', message: 'Pasó el límite del mes' } }, 409))
  const err = await api.retryJob('j1').catch((e: unknown) => e)
  expect(err).toBeInstanceOf(ApiError)
  expect(err).toMatchObject({ status: 409, code: 'over_budget', message: 'Pasó el límite del mes' })
})

test('an empty 204 resolves to undefined', async () => {
  vi.stubGlobal('fetch', reply(undefined, 204))
  await expect(api.cancelJob('j1')).resolves.toBeUndefined()
})

test('a 401 with a session drops the token and goes to login', async () => {
  setToken('old')
  const assign = vi.fn()
  vi.stubGlobal('location', { ...window.location, assign })
  vi.stubGlobal('fetch', reply({ error: { code: 'unauthorized', message: 'Sesión vencida' } }, 401))
  await expect(api.me()).rejects.toThrow('Sesión vencida')
  expect(getToken()).toBeNull()
  expect(assign).toHaveBeenCalledWith('/login')
})
