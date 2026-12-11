import type { Job } from '../data/jobs'

/**
 * Scripts that do not use Latin letters: Greek, Cyrillic, Hebrew, Arabic,
 * Devanagari, Thai, Hangul, Hiragana, Katakana, Han and fullwidth forms.
 *
 * Accented Latin letters (é, ü, ç, ø, ł) are allowed, so a city such as
 * "São Paulo" stays on the map.
 */
const NON_LATIN_SCRIPT =
  /[\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/

/** True when the text is written in Latin letters. */
export function isLatinText(value: string | null | undefined): boolean {
  return typeof value === 'string' && !NON_LATIN_SCRIPT.test(value)
}

/**
 * A listing the map can present in English: its title, company and place are
 * written in Latin letters. Listings written in another script are left out
 * instead of being shown untranslated.
 */
export function isEnglishListing(job: Job): boolean {
  return (
    isLatinText(job.title) && isLatinText(job.company) && isLatinText(job.city) && isLatinText(job.country)
  )
}
