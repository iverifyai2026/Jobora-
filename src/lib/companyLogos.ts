/**
 * Employer logos for the company strip.
 *
 * Each well-known employer is tied to the website its brand belongs to. The
 * logo comes from that site's own icon, served by Google's public favicon
 * service: no key, no account, and no copied brand file in this repository.
 * When a name has no website here, the strip keeps its coloured letter badge.
 */
const DOMAINS: Record<string, string> = {
  'google': 'google.com',
  'amazon': 'amazon.com',
  'microsoft': 'microsoft.com',
  'apple': 'apple.com',
  'meta': 'meta.com',
  'netflix': 'netflix.com',
  'spotify': 'spotify.com',
  'stripe': 'stripe.com',
  'shopify': 'shopify.com',
  'uber': 'uber.com',
  'airbnb': 'airbnb.com',
  'booking.com': 'booking.com',
  'revolut': 'revolut.com',
  'monzo': 'monzo.com',
  'salesforce': 'salesforce.com',
  'adobe': 'adobe.com',
  'nvidia': 'nvidia.com',
  'openai': 'openai.com',
  'github': 'github.com',
  'atlassian': 'atlassian.com',
  'canva': 'canva.com',
  'figma': 'figma.com',
  'klarna': 'klarna.com',
  'wise': 'wise.com',
  'sap': 'sap.com',
  'ibm': 'ibm.com',
  'oracle': 'oracle.com',
  'intel': 'intel.com',
  'cisco': 'cisco.com',
  'paypal': 'paypal.com',
  'cloudflare': 'cloudflare.com',
  'datadog': 'datadoghq.com',
  'intercom': 'intercom.com',
  'zalando': 'zalando.com',
  'bolt': 'bolt.eu',
  'grab': 'grab.com',
  'nubank': 'nubank.com.br',
  'rakuten': 'rakuten.com',
  'samsung': 'samsung.com',
  'siemens': 'siemens.com',
  'unilever': 'unilever.com',
  'shell': 'shell.com',
  'hsbc': 'hsbc.com',
  'jpmorgan chase': 'jpmorganchase.com',
  'goldman sachs': 'goldmansachs.com',
  'visa': 'visa.com',
  'mastercard': 'mastercard.com',
  'accenture': 'accenture.com',
  'deloitte': 'deloitte.com',
  'tesla': 'tesla.com',
  'moderna': 'modernatx.com',
  'astrazeneca': 'astrazeneca.com',
  'sony': 'sony.com',
  'infosys': 'infosys.com',
  'flipkart': 'flipkart.com',
  'maersk': 'maersk.com',
  'dhl': 'dhl.com',
  'anthropic': 'anthropic.com',
  'databricks': 'databricks.com',
  'mongodb': 'mongodb.com',
  'coinbase': 'coinbase.com',
  'reddit': 'reddit.com',
  'pinterest': 'pinterest.com',
  'notion': 'notion.so',
  'gitlab': 'gitlab.com',
  'dropbox': 'dropbox.com',
  'instacart': 'instacart.com',
  'twitch': 'twitch.tv',
  'discord': 'discord.com',
  'asana': 'asana.com',
  'gusto': 'gusto.com',
  'ramp': 'ramp.com',
  'linear': 'linear.app',
}

/** The website of an employer, when the list knows it. */
export function companyDomain(name: string): string | null {
  return DOMAINS[name.trim().toLowerCase()] ?? null
}

/**
 * A square logo for an employer, or `null` when the list has no website for
 * that name. The image is 128 px, which stays sharp on a phone at 34 px.
 */
export function companyLogoUrl(name: string): string | null {
  const domain = companyDomain(name)
  if (!domain) return null
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`
}
