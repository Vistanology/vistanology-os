export function greetingName(name: string) {
  const personal = name.trim().replace(/^(?:dra?|prof(?:a)?|sr(?:a)?)\.?\s+/i, '').trim();
  return personal.split(/\s+/)[0]?.replace(/\.+$/, '') || 'você';
}
