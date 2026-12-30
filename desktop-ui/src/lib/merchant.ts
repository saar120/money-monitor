/** A bank description without the dates, reference numbers and card numbers banks add to it. */
export function merchantName(description: string): string {
  const name = description
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\d{2}\/\d{2}(?:\/\d{2,4})?/g, '')
    .replace(/\s*#?\d{5,}$/g, '')
    .trim();
  return (name || 'Transaction')
    .replace(/\d(?:[ -]*\d){11,}/g, (digits) => ` •••• ${digits.replace(/\D/g, '').slice(-4)} `)
    .trim();
}
