import { cleanup, render } from '@testing-library/react'
import Markdown from 'react-markdown'
import { afterEach, expect, test } from 'vitest'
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
