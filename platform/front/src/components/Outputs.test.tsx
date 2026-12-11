import { cleanup, fireEvent, render } from '@testing-library/react'
import Markdown from 'react-markdown'
import { afterEach, expect, test, vi } from 'vitest'
import { articleUrls } from '../logic.ts'

afterEach(cleanup)

test('model markdown: only the job media load as images, links keep the default sanitizer', () => {
  const byName = new Map([['cabecera.png', 'https://storage.googleapis.com/b/cabecera.png']])
  const md = '![a](../../assets/cabecera.png) ![p](https://evil.example/pixel.gif) [x](javascript:alert(1)) [y](/blog/otro/)'
  const { container } = render(<Markdown urlTransform={articleUrls(byName)}>{md}</Markdown>)
  const srcs = [...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))
  expect(srcs).toEqual(['https://storage.googleapis.com/b/cabecera.png', null])
  const hrefs = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href'))
  expect(hrefs).toEqual(['', '/blog/otro/'])
})

test('field drafts: length against the limit, missing facts highlighted and listed', async () => {
  const { FieldDrafts } = await import('./Outputs.tsx')
  const { outputKind } = await import('../logic.ts')
  const output = {
    resumen: 'Revisa el teléfono.',
    campos: [
      { campo: 'Descripción', texto: 'Ferretería en David. Llama al [FALTA: teléfono principal].', limite: 750, nota: '' },
      { campo: 'Eslogan', texto: 'x'.repeat(130), limite: 120, nota: 'Recórtalo.' },
    ],
    faltantes: [{ dato: 'Teléfono principal', motivo: 'Descripción' }],
  }
  expect(outputKind(output)).toBe('fields')
  const { container, getByText } = render(<FieldDrafts output={output} />)
  expect(container.querySelector('mark')?.textContent).toBe('[FALTA: teléfono principal]')
  expect(getByText('130 / 120 caracteres').className).toContain('text-red-300')
  expect(getByText('Teléfono principal')).toBeTruthy()
  expect(container.querySelectorAll('button')).toHaveLength(2)
  cleanup()

  // With known field ids, each text can be put into its field, one by one or all at once.
  const onUse = vi.fn()
  const r = render(<FieldDrafts output={{ ...output, campos: output.campos.map((c, i) => ({ ...c, campo: ['description', 'tagline'][i]! })) }} onUse={onUse} labels={new Map([['description', 'Descripción'], ['tagline', 'Eslogan']])} />)
  fireEvent.click(r.getAllByRole('button', { name: 'Usar' })[1]!)
  expect(onUse).toHaveBeenCalledWith('tagline', 'x'.repeat(130))
  fireEvent.click(r.getByRole('button', { name: 'Usar todos los textos' }))
  expect(onUse).toHaveBeenCalledTimes(3)
})
