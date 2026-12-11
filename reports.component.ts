import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { PdfButton } from '../../../shared/components/pdf-button.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate, peso } from '../../../core/format';
import { CHANNEL } from '../../../shared/models/payment.model';

interface Row { label: string; n: number; amount: number }
interface CourseRow { course: string; students: number; payments: number; collected: number; collectible: number; discounts: number }
interface Collectible { student_number: string; name: string; course: string; balance: number; overdue: number; next_due: string | null }
interface YearRow { year_level: number; students: number; payments: number; collected: number; collectible: number }
interface CashierRow { day: string; cashier: string; n: number; cash: number; gcash: number; maya: number; card: number; bank: number; total: number; refunds: number; net: number }
interface AgingRow { student_number: string; name: string; course: string; current: number; d30: number; d60: number; d90: number; total: number }
interface Aging { buckets: { current: number; d30: number; d60: number; d90: number; total: number }; students: number; top: AgingRow[] }
interface Report {
  by_year_level: YearRow[]; by_cashier: CashierRow[]; aging: Aging;
  total: { amount: number; n: number }; by_channel: Row[]; by_day: Row[]; outstanding: Row[];
  by_course: CourseRow[]; collectibles: { n: number; balance: number; overdue: number; top: Collectible[] }; scholars: Row[];
}

const iso = (d: Date) => d.toLocaleDateString('en-CA');

@Component({
  selector: 'app-financial-reports',
  imports: [AppShell, Icon, PdfButton],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss',
})
export class FinancialReports {
  private http = inject(HttpClient);
  readonly peso = peso;
  readonly date = formatDate;

  start = signal(iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  end = signal(iso(new Date()));
  preset = signal('month');
  data = signal<Report | null>(null);
  error = signal('');
  loading = signal(false);

  // bulk printing
  course = signal('');
  year = signal('');
  batch = signal(1);

  readonly presets: [string, string][] = [['today', 'Today'], ['month', 'This month'], ['last', 'Last month'], ['year', 'This year']];

  year4 = computed(() => this.end().slice(0, 4));
  outstandingTotal = computed(() => (this.data()?.outstanding ?? []).reduce((s, r) => s + r.amount, 0));
  outstandingStudents = computed(() => (this.data()?.outstanding ?? []).reduce((s, r) => s + r.n, 0));
  average = computed(() => { const t = this.data()?.total; return t && t.n ? t.amount / t.n : 0; });

  channels = computed(() => this.bars(this.data()?.by_channel ?? [], (l) => CHANNEL[l] ?? l));
  days = computed(() => this.bars(this.data()?.by_day ?? [], (l) => formatDate(l)));
  courses = computed(() => this.bars(this.data()?.outstanding ?? [], (l) => l));
  scholarBars = computed(() => this.bars(this.data()?.scholars ?? [], (l) => l));
  courseTotal = computed(() => (this.data()?.by_course ?? []).reduce(
    (t, r) => ({ students: t.students + r.students, payments: t.payments + r.payments, collected: t.collected + r.collected,
      collectible: t.collectible + r.collectible, discounts: t.discounts + r.discounts }),
    { students: 0, payments: 0, collected: 0, collectible: 0, discounts: 0 }));

  yearTotal = computed(() => (this.data()?.by_year_level ?? []).reduce(
    (t, r) => ({ students: t.students + r.students, payments: t.payments + r.payments, collected: t.collected + r.collected, collectible: t.collectible + r.collectible }),
    { students: 0, payments: 0, collected: 0, collectible: 0 }));
  cashierTotal = computed(() => (this.data()?.by_cashier ?? []).reduce(
    (t, r) => ({ n: t.n + r.n, cash: t.cash + r.cash, gcash: t.gcash + r.gcash, maya: t.maya + +r.maya, card: t.card + +r.card, bank: t.bank + r.bank, refunds: t.refunds + r.refunds, net: t.net + r.net }),
    { n: 0, cash: 0, gcash: 0, maya: 0, card: 0, bank: 0, refunds: 0, net: 0 }));
  agingBars = computed(() => {
    const b = this.data()?.aging.buckets;
    if (!b) return [];
    const rows: [string, number, boolean][] = [['Not yet due', b.current, false], ['0-30 days overdue', b.d30, false], ['31-60 days overdue', b.d60, true], ['Over 60 days overdue', b.d90, true]];
    const max = Math.max(...rows.map((r) => r[1]), 1);
    return rows.map(([name, amount, red]) => ({ name, amount, red, pct: Math.max((amount / max) * 100, amount ? 2 : 0) }));
  });

  private bars(rows: Row[], name: (l: string) => string) {
    const max = Math.max(...rows.map((r) => r.amount), 1);
    return rows.map((r) => ({ name: name(r.label), n: r.n, amount: r.amount, pct: Math.max((r.amount / max) * 100, r.amount ? 2 : 0) }));
  }

  constructor() { this.load(); }

  pick(kind: string): void {
    const now = new Date(), y = now.getFullYear(), m = now.getMonth();
    const r: Record<string, [Date, Date]> = {
      today: [now, now], month: [new Date(y, m, 1), now], last: [new Date(y, m - 1, 1), new Date(y, m, 0)], year: [new Date(y, 0, 1), now],
    };
    this.preset.set(kind); this.start.set(iso(r[kind][0])); this.end.set(iso(r[kind][1])); this.load();
  }
  custom(which: 'start' | 'end', v: string): void {
    if (!v) return;
    (which === 'start' ? this.start : this.end).set(v);
    this.preset.set('custom');
    if (this.start() <= this.end()) this.load(); else this.error.set('The start date must be on or before the end date.');
  }

  load(): void {
    this.loading.set(true); this.error.set('');
    this.http.get<Report>(`${API_URL}/accounting/reports`, { params: { start: this.start(), end: this.end() } }).subscribe({
      next: (r) => { this.data.set(r); this.loading.set(false); },
      error: (e) => { this.loading.set(false); this.error.set(parseApiErrors(e).general); },
    });
  }

  excel(): void {
    this.http.get(`${API_URL}/accounting/reports.csv`, { params: { start: this.start(), end: this.end() }, responseType: 'blob' }).subscribe({
      next: (b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `collections_${this.start()}_${this.end()}.csv`; a.click(); URL.revokeObjectURL(a.href); },
      error: (e) => this.error.set(parseApiErrors(e).general),
    });
  }
  v = (e: Event) => (e.target as HTMLInputElement).value;
}