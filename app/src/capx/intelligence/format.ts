export function readable(value: string) {
  return value.replace(/[-_]/g, ' ').replace(/^./, initial => initial.toUpperCase());
}

export function errorText(reason: unknown) {
  return reason instanceof Error && reason.message ? reason.message : 'The request failed. Try again.';
}

export function formatDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function safeHref(url: string) {
  if (/^#\/[\w/-]+(?:\?[^\s]*)?$/.test(url)) return url;
  try {
    const parsed = new URL(url, window.location.origin);
    if (url.startsWith('https://') || (url.startsWith('/') && !url.startsWith('//') && parsed.origin === window.location.origin)) return parsed.href;
  } catch { /* unrecognized URLs are displayed as text */ }
  return undefined;
}
