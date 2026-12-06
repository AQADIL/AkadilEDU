export const MAX_SIZE = 10 * 1024 * 1024;
export const MAX_FILES = 5;
export const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain'];
export function formatFileSize(bytes, locale) {
  const exponent = bytes >= 1024 * 1024 ? 2 : bytes >= 1024 ? 1 : 0;
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: ['byte', 'kilobyte', 'megabyte'][exponent],
    unitDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(bytes / 1024 ** exponent);
}
export function fileError(file, count) {
  if (count >= MAX_FILES) return 'limit';
  if (!TYPES.includes(file.type)) return 'type';
  if (!file.size || file.size > MAX_SIZE) return 'size';
  return null;
}
