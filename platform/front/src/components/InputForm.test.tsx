import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { InputField } from '../api/types.ts'
import InputForm from './InputForm.tsx'

afterEach(cleanup)

const fields: InputField[] = [
  { name: 'tema', label: 'Tema', type: 'text', required: true },
  { name: 'notas', label: 'Notas', type: 'textarea' },
  { name: 'pilar', label: 'Pilar', type: 'select', options: ['datos', 'automatizacion'] },
  { name: 'redes', label: 'Redes', type: 'multiselect', options: ['linkedin', 'instagram', 'gbp'], required: true },
  { name: 'fecha', label: 'Fecha', type: 'date' },
  { name: 'url', label: 'Artículo', type: 'url' },
  { name: 'nombrar_cliente', label: 'Nombrar al cliente', type: 'boolean' },
]

test('renders every field type with a label, and network options by name', () => {
  render(<InputForm fields={fields} onSubmit={() => {}} />)
  expect(screen.getByLabelText('Tema *')).toHaveAttribute('type', 'text')
  expect(screen.getByLabelText('Notas').tagName).toBe('TEXTAREA')
  expect(screen.getByLabelText('Pilar').tagName).toBe('SELECT')
  expect(screen.getByRole('group', { name: 'Redes *' })).toBeInTheDocument()
  expect(screen.getByLabelText('Perfil de Empresa en Google')).toHaveAttribute('type', 'checkbox')
  expect(screen.getByLabelText('Fecha')).toHaveAttribute('type', 'date')
  expect(screen.getByLabelText('Artículo')).toHaveAttribute('type', 'url')
  expect(screen.getByLabelText('Nombrar al cliente')).toHaveAttribute('type', 'checkbox')
})

test('a required multiselect left empty blocks the submit and says what is missing', () => {
  const onSubmit = vi.fn()
  render(<InputForm fields={fields} onSubmit={onSubmit} />)
  fireEvent.change(screen.getByLabelText('Tema *'), { target: { value: 'Facturas en PDF' } })
  fireEvent.click(screen.getByRole('button', { name: 'Crear trabajo' }))
  expect(onSubmit).not.toHaveBeenCalled()
  expect(screen.getByRole('alert')).toHaveTextContent('Falta completar: Redes')
})

test('submits typed values and leaves empty optional fields out', () => {
  const onSubmit = vi.fn()
  render(<InputForm fields={fields} onSubmit={onSubmit} />)
  fireEvent.change(screen.getByLabelText('Tema *'), { target: { value: '  Facturas en PDF ' } })
  fireEvent.change(screen.getByLabelText('Pilar'), { target: { value: 'datos' } })
  fireEvent.click(screen.getByLabelText('LinkedIn'))
  fireEvent.click(screen.getByLabelText('Instagram'))
  fireEvent.click(screen.getByRole('button', { name: 'Crear trabajo' }))
  expect(onSubmit).toHaveBeenCalledWith({ tema: 'Facturas en PDF', pilar: 'datos', redes: ['linkedin', 'instagram'], nombrar_cliente: false })
})
