const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function money(amountCents: number | null) {
  return amountCents === null ? 'A definir' : currency.format(amountCents / 100);
}

export function currencyInput(amount: FormDataEntryValue | null) {
  const value = String(amount ?? '').trim().replace(',', '.');
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
