import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { vi } from 'vitest'
import type { Me, Role } from './api/types.ts'
import App from './App.tsx'

/** Mocks fetch by "METHOD /path?query"; returns the spy so tests can check what was sent. */
export function mockApi(routes: Record<string, unknown>) {
  const spy = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url.replace(/^\/api/, '')}`
    if (!(key in routes)) return new Response(JSON.stringify({ error: { code: 'unmocked', message: `unmocked ${key}` } }), { status: 500 })
    return new Response(JSON.stringify(routes[key]))
  })
  vi.stubGlobal('fetch', spy)
  return spy
}

export function renderAt(path: string) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

export const meAs = (role: Role): Me => ({
  user: { id: 'u1', tenantId: role === 'platform_admin' ? null : 't1', email: 'jose@example.com', role, createdAt: '2026-12-01T00:00:00Z' },
  tenant:
    role === 'platform_admin'
      ? null
      : { id: 't1', slug: 'acme', name: 'Acme', settings: {}, monthlyLimitUsd: 50, paused: false, createdAt: '2026-12-01T00:00:00Z' },
})
