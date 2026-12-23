import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { ChecklistFile, ChecklistResponse } from '../api/types.ts'
import type { Field } from './data.ts'
import { FileField } from './FileField.tsx'

vi.mock('../api/client.ts', () => ({ api: { checklistFile: async () => new Blob(['x']) } }))
afterEach(cleanup)
URL.createObjectURL = () => 'blob:x'
URL.revokeObjectURL = () => {}

const png: ChecklistFile = { id: 'f1', itemId: 'media-kit', fieldId: 'logo-primary', name: 'logo.png', mime: 'image/png', size: 10, createdAt: '' }
const pdf: ChecklistFile = { ...png, id: 'f2', name: 'acta.pdf', mime: 'application/pdf' }
const field = (over: Partial<Field>): Field => ({ id: 'logo-primary', name: 'x', aliases: [], label: { es: 'Logo', en: 'Logo' }, type: 'file', accept: 'image/*', ...over })

function show(f: Field, files: ChecklistFile[]) {
  const qc = new QueryClient()
  qc.setQueryData<ChecklistResponse>(['checklist', 't1'], { context: '', progress: [], files, publicBase: 'https://app.test/f/abc123' })
  render(
    <QueryClientProvider client={qc}>
      <FileField field={f} files={files} tenantId="t1" itemId="media-kit" label="Logo" />
    </QueryClientProvider>,
  )
}

test('a public image gets a Copy link button and the one-time hint', () => {
  show(field({ public: true }), [png])
  expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
  expect(screen.getByText('Cualquiera con este enlace puede ver el archivo.')).toBeInTheDocument()
})

test('no button on a private field or on a public field holding a document', () => {
  show(field({}), [png])
  expect(screen.queryByRole('button', { name: 'Copiar enlace' })).toBeNull()
  cleanup()
  show(field({ public: true, accept: 'application/pdf,image/*' }), [pdf])
  expect(screen.queryByRole('button', { name: 'Copiar enlace' })).toBeNull()
})
