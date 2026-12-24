// The public homepage lives in its own site (repo iapuru-website); the app only links to it.
import type { Lang } from './i18n.tsx'
import { initialLang } from './ui.tsx'

export const SITE = 'https://iapuru.com'
const PATHS = {
  home: { en: '/', es: '/es/' },
  terms: { en: '/terms/', es: '/es/terminos/' },
  privacy: { en: '/privacy/', es: '/es/privacidad/' },
} satisfies Record<string, Record<Lang, string>>

/** A page of the homepage site in the given language (default: the app's own, as initialLang decides). */
export const siteUrl = (page: keyof typeof PATHS = 'home', lang: Lang = initialLang()) => `${SITE}${PATHS[page][lang]}`
