/** ₱1,234.50 */
export function peso(n: number | string | null | undefined, decimals = 2): string {
  const v = Number(n ?? 0);
  return '₱' + (isFinite(v) ? v : 0).toLocaleString('en-PH', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function formatDate(d: string | null | undefined): string {
  if (!d) return '-';
  const date = new Date(d);
  return isNaN(+date) ? '-' : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "2026-06" -> "Jun 2026" */
export function monthLabel(m: string): string {
  const [y, mo] = m.split('-');
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${names[parseInt(mo, 10) - 1] ?? mo} ${y}`;
}

export function daysUntil(date: string | null | undefined): number | null {
  return date ? Math.ceil((new Date(date).getTime() - Date.now()) / 86_400_000) : null;
}