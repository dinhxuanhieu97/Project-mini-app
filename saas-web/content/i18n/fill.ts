export function fill(text: string, values: Record<string, string | number>) {
  return text.replace(/\{(\w+)\}/g, (slot, key: string) => String(values[key] ?? slot));
}
