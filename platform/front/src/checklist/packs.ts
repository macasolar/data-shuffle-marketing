// Starter packs: the 15 to 35 tasks to show first for each business type (the type is a profile answer, see profile.ts).
import { parseAnswers, QUESTIONS } from './profile.ts'
import packs from './packs.json'

export const BUSINESS_TYPES = QUESTIONS.find((q) => q.key === 'type')!.options

/** Task ids for a business type; with no (or an unknown) type, the "other" pack. */
export const starterPack = (type: string | undefined): string[] => (packs as Record<string, string[]>)[type ?? ''] ?? packs.other

/** The type from the stored profile values (the `business-profile` task values), or undefined if unanswered. */
export const businessTypeOf = (profile: Record<string, string> | undefined) => parseAnswers(profile).type
