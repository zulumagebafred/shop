/**
 * Strips internal wholesale/supplier attribution phrases (e.g.
 * "Sourced via AMLA PERFUMES (PTY) LTD.") so supplier names are never
 * exposed on the public storefront or storefront search.
 */
export function stripSupplierAttribution(rawDescription: string): string {
  const input = String(rawDescription ?? '');
  if (!input.trim()) return '';

  return input
    .replace(
      /\s*Sourced\s+via\s+AMLA\s+PERFUMES(?:\s*\(PTY\)\s*LTD\.?)?\.*/gi,
      ''
    )
    .replace(
      /\s*Sourced\s+via\s+(?:[^\n.]|\.(?!\s+[A-Z]|\s*$))*(?:\.\s*(?:LTD|PTY|INC|CO)\.?)?\.*/gi,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .replace(/\.{2,}/g, '.')
    .trim();
}
