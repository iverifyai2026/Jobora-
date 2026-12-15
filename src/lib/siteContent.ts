import { supabase } from './supabase'

export type HomepageCta = {
  title: string
  text: string
  buttonLabel: string
  note: string
}

export type HomepageHero = {
  eyebrow: string
  hook: string
  lead: string
}

export type FooterLink = {
  label: string
  url: string
}

export const DEFAULT_CTA: HomepageCta = {
  title: 'Apply links are free.',
  text: 'One account opens every application link and the company details behind it.',
  buttonLabel: 'Unlock apply links',
  note: 'Free to join · No card · Cancel any time',
}

export const DEFAULT_HERO: HomepageHero = {
  eyebrow: 'Live roles worldwide',
  hook: 'Green job opportunities from around the world.',
  lead: 'Well-known employers come first, then remote roles. Every card shows the company, the city and the salary when the employer publishes it. Open the apply link with a free account.',
}

export const DEFAULT_FOOTER_LINKS: FooterLink[] = [
  { label: 'Job list', url: '/lists' },
  { label: 'Blog', url: '/blog' },
  { label: 'Privacy policy', url: '/privacy' },
  { label: 'Email', url: 'mailto:jobora2026@gmail.com' },
]

function describeError(message: string | undefined): string {
  const raw = (message ?? '').trim()
  const lower = raw.toLowerCase()
  if (!raw) return 'Could not save. Try again.'
  if (lower.includes('row-level security') || lower.includes('permission denied'))
    return 'This account may not edit site content.'
  if (lower.includes('failed to fetch') || lower.includes('network'))
    return 'Cannot reach the server. Check your connection and try again.'
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

export async function getHomepageCta(): Promise<HomepageCta> {
  const { data, error } = await supabase
    .from('site_content')
    .select('value')
    .eq('key', 'homepage_cta')
    .maybeSingle()

  if (error || !data?.value) return DEFAULT_CTA
  return { ...DEFAULT_CTA, ...(data.value as Partial<HomepageCta>) }
}

export async function saveHomepageCta(input: HomepageCta): Promise<{ ok: boolean; message?: string }> {
  const { error } = await supabase
    .from('site_content')
    .upsert(
      { key: 'homepage_cta', value: input, updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    )
  if (error) return { ok: false, message: describeError(error.message) }
  return { ok: true }
}

export async function getHomepageHero(): Promise<HomepageHero> {
  const { data, error } = await supabase
    .from('site_content')
    .select('value')
    .eq('key', 'homepage_hero')
    .maybeSingle()

  if (error || !data?.value) return DEFAULT_HERO
  return { ...DEFAULT_HERO, ...(data.value as Partial<HomepageHero>) }
}

export async function saveHomepageHero(input: HomepageHero): Promise<{ ok: boolean; message?: string }> {
  const { error } = await supabase
    .from('site_content')
    .upsert(
      { key: 'homepage_hero', value: input, updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    )
  if (error) return { ok: false, message: describeError(error.message) }
  return { ok: true }
}

export async function getFooterLinks(): Promise<FooterLink[]> {
  const { data, error } = await supabase
    .from('site_content')
    .select('value')
    .eq('key', 'footer_links')
    .maybeSingle()

  if (error || !Array.isArray(data?.value)) return DEFAULT_FOOTER_LINKS
  const links = (data.value as FooterLink[]).filter(
    (entry) => entry && typeof entry.label === 'string' && typeof entry.url === 'string',
  )
  return links.length > 0 ? links : DEFAULT_FOOTER_LINKS
}

export async function saveFooterLinks(input: FooterLink[]): Promise<{ ok: boolean; message?: string }> {
  const { error } = await supabase
    .from('site_content')
    .upsert(
      { key: 'footer_links', value: input, updated_at: new Date().toISOString() },
      { onConflict: 'key' },
    )
  if (error) return { ok: false, message: describeError(error.message) }
  return { ok: true }
}