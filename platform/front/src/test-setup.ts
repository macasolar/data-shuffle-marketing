import '@testing-library/jest-dom/vitest'
import { beforeEach } from 'vitest'

// The default language follows the browser: tests assume a Spanish one unless they set another.
beforeEach(() => {
  Object.defineProperty(navigator, 'languages', { value: ['es-PA'], configurable: true })
})
