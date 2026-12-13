import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate } from '../../../core/format';

type State = 'active' | 'scheduled' | 'draft' | 'expired';
type Balance = 'any' | 'with_balance' | 'overdue';
type Kind = 'general' | 'payment_due';

interface Notice {
  id: number; title: string; message: string; type: Kind; status: 'draft' | 'published'; state: State;
  balance_filter: Balance; course_filter: string[] | null; year_level_filter: number[] | null;
  start_date: string | null; end_date: string | null; created_at: string;
}
interface NoticeList { items: Notice[]; counts: Record<string, number> }
interface Course { id: number; code: string }
interface Form {
  id: number | null; published: boolean; title: string; message: string; type: Kind;
  balance: Balance; courses: string[]; years: number[]; start: string; end: string;
}

const STATE_UI: Record<State, { label: string; chip: string; tone: string }> = {
  active: { label: 'Live now', chip: 'k-chip--ok', tone: '#16a34a' },
  scheduled: { label: 'Scheduled', chip: 'k-chip--info', tone: '#2563eb' },
  draft: { label: 'Draft', chip: '', tone: '#9aa6bd' },
  expired: { label: 'Ended', chip: 'k-chip--warn', tone: '#d99a0b' },
};
const TABS: [string, string][] = [['all', 'All'], ['active', 'Live'], ['scheduled', 'Scheduled'], ['draft', 'Drafts'], ['expired', 'Ended']];
const BALANCE_LABEL: Record<Balance, string> = { any: 'All students', with_balance: 'Students with a balance', overdue: 'Students with an overdue payment' };
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];

/** Nakahandang mensahe (exams at payment): isang pindot, UPPERCASE ang pamagat at may handa nang mensahe (puwede pang dagdagan). */
interface Template { key: string; label: string; match: RegExp; message: string }
const settle = (period: string, what: string, near = 'is coming up') =>
  `The ${period} examination period ${near}. Please settle your ${what} at the cashier’s office or through the Make Payment page of the portal before the examination week, so you can take your exams without interruption.`;
const TEMPLATES: Template[] = [
  { key: 'prelims', label: 'PRELIMS', match: /^prelims?$/i, message: settle('Prelim', 'Prelim payment') },
  { key: 'midterms', label: 'MIDTERMS', match: /^mid[\s-]?terms?$/i, message: settle('Midterm', 'Midterm payment') },
  { key: 'prefinals', label: 'PRE-FINALS', match: /^pre[\s-]?finals?$/i, message: settle('Pre-finals', 'balance') },
  { key: 'finals', label: 'FINALS', match: /^finals?$/i, message: settle('Finals', 'remaining balance', 'is near') },
  { key: 'balance', label: 'PAYMENT REMINDER', match: /^payment reminder$/i,
    message: 'This is a reminder that you still have an unpaid balance. Please settle it at the cashier’s office or through the Make Payment page of the portal.' },
  { key: 'due', label: 'PAYMENT DUE DATE', match: /^payment due date$/i,
    message: 'Your payment due date is coming up. Please pay on or before the due date at the cashier’s office or through the Make Payment page of the portal.' },
  { key: 'overdue', label: 'OVERDUE PAYMENT', match: /^overdue payment$/i,
    message: 'Your payment is already past its due date. Please settle your overdue balance as soon as possible at the cashier’s office or through the Make Payment page of the portal.' },
];
/** "pre finals" -> PRE-FINALS template; undefined kapag hindi exam name lang ang pamagat. */
const examOf = (title: string) => TEMPLATES.find((t) => t.match.test(title.trim()));

/** Ilagay ang standard na mensahe nang hindi binubura ang idinagdag ng accounting. */
function withStandard(current: string, standard: string): string {
  const old = TEMPLATES.find((t) => current.includes(t.message));
  if (old) return current.replace(old.message, standard);
  return current.trim() ? `${standard}\n\n${current.trim()}` : standard;
}

const blank = (): Form => ({ id: null, published: false, title: '', message: '', type: 'general', balance: 'any', courses: [], years: [], start: '', end: '' });

@Component({
  selector: 'app-accounting-notifications',
  imports: [AppShell, Icon],
  templateUrl: './notifications.component.html',
  styleUrl: './notifications.component.scss',
  host: { '(document:keydown.escape)': 'closeDrawer()' },
})
export class AccountingNotifications {
  private http = inject(HttpClient);
  readonly date = formatDate;
  readonly tabs = TABS;
  readonly stateUi = STATE_UI;
  readonly balanceOptions = Object.entries(BALANCE_LABEL) as [Balance, string][];
  readonly yearOptions = [1, 2, 3, 4];
  readonly templates = TEMPLATES;
  readonly ord = (y: number) => ORD[y] ?? `${y}th`;

  data = signal<NoticeList | null>(null);
  courses = signal<Course[]>([]);
  loadError = signal('');
  tab = signal('all');
  kind = signal<'all' | Kind>('all');
  q = signal('');
  drawer = signal(false);
  form = signal<Form>(blank());
  formError = signal('');
  saving = signal(false);
  confirmId = signal<number | null>(null);
  reminding = signal(false);
  toast = signal<{ msg: string; ok: boolean } | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  count = (k: string) => this.data()?.counts[k] ?? 0;

  shown = computed(() => {
    const items = this.data()?.items ?? [];
    const t = this.tab(), k = this.kind(), q = this.q().trim().toLowerCase();
    return items.filter((n) => (t === 'all' || n.state === t) && (k === 'all' || n.type === k)
      && (!q || n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q)));
  });

  /** Sino ang makakakita nito (para sa preview sa drawer). */
  reach = computed(() => {
    const f = this.form();
    const who = BALANCE_LABEL[f.balance].toLowerCase();
    const where = f.courses.length ? `in ${f.courses.join(', ')}` : 'in every course';
    const yr = f.years.length ? `, ${[...f.years].sort().map((y) => ORD[y]).join(' and ')} year only` : ', all year levels';
    return `Shown to ${who} ${where}${yr}.`;
  });

  constructor() {
    this.load();
    this.http.get<Course[]>(`${API_URL}/accounting/courses`).subscribe({ next: (c) => this.courses.set(c), error: () => undefined });
  }

  v = (e: Event) => (e.target as HTMLInputElement).value;

  load(): void {
    this.http.get<NoticeList>(`${API_URL}/accounting/notifications`).subscribe({
      next: (r) => { this.data.set(r); this.loadError.set(''); },
      error: (e) => this.loadError.set(parseApiErrors(e).general),
    });
  }

  /** "Sep 25, 2025 to Sep 27, 2025" / "Starts ..." / "Until ..." / "No date limit" */
  when(n: Notice): string {
    if (n.start_date && n.end_date) return `${formatDate(n.start_date)} to ${formatDate(n.end_date)}`;
    if (n.start_date) return `Starts ${formatDate(n.start_date)}`;
    if (n.end_date) return `Until ${formatDate(n.end_date)}`;
    return 'No date limit';
  }
  who(n: Notice): string[] {
    const out = [BALANCE_LABEL[n.balance_filter]];
    if (n.course_filter?.length) out.push(n.course_filter.join(', '));
    if (n.year_level_filter?.length) out.push([...n.year_level_filter].sort().map((y) => ORD[y]).join(', ') + ' year');
    return out;
  }

  // ---- drawer ----
  openNew(): void { this.form.set(blank()); this.formError.set(''); this.drawer.set(true); this.focusTitle(); }
  openEdit(n: Notice): void {
    this.form.set({
      id: n.id, published: n.status === 'published', title: n.title, message: n.message, type: n.type, balance: n.balance_filter,
      courses: [...(n.course_filter ?? [])], years: [...(n.year_level_filter ?? [])], start: n.start_date ?? '', end: n.end_date ?? '',
    });
    this.formError.set(''); this.drawer.set(true); this.focusTitle();
  }
  closeDrawer(): void { if (this.drawer()) { this.drawer.set(false); this.saving.set(false); } }
  private focusTitle(): void { setTimeout(() => document.getElementById('nf-title')?.focus(), 50); }

  /** Punan ang pamagat at mensahe; payment reminder ito para sa mga may balanse. */
  useTemplate(t: Template): void {
    this.form.update((f) => ({ ...f, title: t.label, message: withStandard(f.message, t.message), type: 'payment_due' as Kind, balance: (t.key === 'overdue' ? 'overdue' : 'with_balance') as Balance }));
    this.formError.set('');
  }
  pickTemplate(e: Event): void {
    const t = TEMPLATES.find((x) => x.key === this.v(e));
    if (t) this.useTemplate(t);
  }
  picked(): string { return TEMPLATES.find((t) => this.form().message.includes(t.message))?.key ?? ''; }

  /** Kapag exam name ang itinype sa pamagat: gawing UPPERCASE, at punan ang mensahe kung wala pa. */
  tidyTitle(): void {
    const t = examOf(this.form().title);
    if (!t) return;
    if (!this.form().message.trim()) this.useTemplate(t);
    else this.set('title', t.label);
  }

  set<K extends keyof Form>(key: K, value: Form[K]): void { this.form.update((f) => ({ ...f, [key]: value }) as Form); }
  toggleCourse(code: string): void {
    const l = this.form().courses;
    this.set('courses', l.includes(code) ? l.filter((c) => c !== code) : [...l, code]);
  }
  toggleYear(y: number): void {
    const l = this.form().years;
    this.set('years', l.includes(y) ? l.filter((c) => c !== y) : [...l, y]);
  }

  save(publish: boolean): void {
    this.tidyTitle();
    const f = this.form();
    if (f.title.trim().length < 3) { this.formError.set('Add a title (at least 3 characters).'); return; }
    if (f.message.trim().length < 3) { this.formError.set('Write the message students will read.'); return; }
    if (f.start && f.end && f.end < f.start) { this.formError.set('The end date must be on or after the start date.'); return; }
    this.formError.set(''); this.saving.set(true);
    const body = {
      title: f.title.trim(), message: f.message.trim(), type: f.type, balance_filter: f.balance,
      course_filter: f.courses.length ? f.courses : null, year_level_filter: f.years.length ? f.years : null,
      start_date: f.start || null, end_date: f.end || null, publish,
    };
    const req = f.id ? this.http.put(`${API_URL}/accounting/notifications/${f.id}`, body) : this.http.post(`${API_URL}/accounting/notifications`, body);
    req.subscribe({
      next: () => {
        this.saving.set(false); this.drawer.set(false); this.load();
        this.say(publish ? (f.published ? 'Changes saved.' : 'Published.') : 'Saved as draft.', true);
      },
      error: (e) => { this.saving.set(false); this.formError.set(parseApiErrors(e).general || 'Check the highlighted details and try again.'); },
    });
  }

  /** Manual na pindot ng automatic reminder job (hindi dodoblehin ang mga naipadala na). */
  sendReminders(): void {
    this.reminding.set(true);
    this.http.post<{ due_soon: number; overdue: number; skipped?: string }>(`${API_URL}/accounting/reminders/run`, {}).subscribe({
      next: (r) => {
        this.reminding.set(false);
        const n = (r.due_soon ?? 0) + (r.overdue ?? 0);
        this.say(r.skipped ? `Nothing sent: ${r.skipped}.` : n ? `Sent ${r.due_soon} due-soon and ${r.overdue} overdue reminder(s).` : 'No new reminders to send. Everyone due has already been notified.', true);
      },
      error: (e) => { this.reminding.set(false); this.say(parseApiErrors(e).general, false); },
    });
  }

  setPublished(n: Notice, published: boolean): void {
    this.http.post(`${API_URL}/accounting/notifications/${n.id}/publish`, { published }).subscribe({
      next: () => { this.load(); this.say(published ? 'Published.' : 'Moved to drafts.', true); },
      error: (e) => this.say(parseApiErrors(e).general, false),
    });
  }

  remove(n: Notice): void {
    this.http.delete(`${API_URL}/accounting/notifications/${n.id}`).subscribe({
      next: () => { this.confirmId.set(null); this.load(); this.say('Deleted.', true); },
      error: (e) => this.say(parseApiErrors(e).general, false),
    });
  }

  private say(msg: string, ok: boolean): void {
    this.toast.set({ msg, ok });
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 3500);
  }
}