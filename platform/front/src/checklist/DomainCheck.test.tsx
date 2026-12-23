import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockApi } from '../test-utils.tsx'
import { DomainCheck } from './DomainCheck.tsx'

afterEach(cleanup)
const show = () => render(<QueryClientProvider client={new QueryClient()}><DomainCheck /></QueryClientProvider>)
const reply = (status: string, extra = {}) => ({ name: 'minegocio.com', status, label: '', registrar: null, expires: null, note: '', ...extra })

test('checks a domain: "Parece libre", never "disponible", with the buying note', async () => {
  const spy = mockApi({ 'GET /checklist/domain-check?name=minegocio.com': reply('looks_free') })
  show()
  fireEvent.change(screen.getByLabelText('Dominio (por ejemplo minegocio.com)'), { target: { value: ' MiNegocio.com ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
  expect(await screen.findByText(/Parece libre/)).toBeInTheDocument()
  expect(screen.getByText(/Solo comprarlo confirma/)).toBeInTheDocument()
  expect(spy).toHaveBeenCalledWith('/api/checklist/domain-check?name=minegocio.com', expect.anything())
})

test('registered shows registrar and expiry; "No se pudo revisar" on failure; a bad name explains the format', async () => {
  mockApi({
    'GET /checklist/domain-check?name=minegocio.com': reply('registered', { registrar: 'Namecheap', expires: '2027-05-01T00:00:00Z' }),
    'GET /checklist/domain-check?name=raro.com': reply('unknown', { name: 'raro.com' }),
  })
  show()
  const input = screen.getByLabelText('Dominio (por ejemplo minegocio.com)')
  fireEvent.change(input, { target: { value: 'minegocio.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
  expect(await screen.findByText(/^: Registrado$/)).toBeInTheDocument()
  expect(screen.getByText('Registrador: Namecheap')).toBeInTheDocument()
  expect(screen.getByText('Vence: 2027-05-01')).toBeInTheDocument()
  fireEvent.change(input, { target: { value: 'raro.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
  expect(await screen.findByText(/No se pudo revisar/)).toBeInTheDocument()
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ error: { code: 'bad_domain', message: 'x' } }), { status: 400 }))
  fireEvent.change(input, { target: { value: 'mal' } })
  fireEvent.click(screen.getByRole('button', { name: 'Revisar' }))
  expect(await screen.findByText(/Escribe un dominio como minegocio.com/)).toBeInTheDocument()
})
