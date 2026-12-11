import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { PdfButton } from '../../../shared/components/pdf-button.component';
import { StudentForm } from '../manage/student-form.component';
import { LedgerActions } from './ledger-actions.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate, peso } from '../../../core/format';
import { TERM_STATUS, TX_STATUS } from '../../../shared/models/payment.model';

/** Kulay ng status ng student (solid fill para agad makita ng accounting). */
const STATUS_LABEL: Record<string, string> = { active: 'Active', graduated: 'Graduated', dropped: 'Dropped', suspended: 'Suspended', inactive: 'Inactive' };
const YEAR_LABEL: Record<number, string> = { 1: '1st Year', 2: '2nd Year', 3: '3rd Year', 4: '4th Year', 5: '5th Year', 6: '6th Year' };
const CHIP: Record<string, string> = { 'b-green': 'k-chip--ok', 'b-yellow': 'k-chip--warn', 'b-blue': 'k-chip--info', 'b-red': 'k-chip--bad' };
const initials = (name: string) => name.split(/[\s,]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const schoolYear = () => { const d = new Date(); const y = d.getFullYear(); return d.getMonth() >= 5 ? `${y}-${y + 1}` : `${y - 1}-${y}`; };

/** Student Fee Management: hanapin ang student, tingnan ang balance, tumanggap ng bayad, gumawa ng assessment. */
@Component({
  selector: 'app-accounting-students',
  imports: [AppShell, RouterLink, PdfButton, StudentForm, Icon, LedgerActions],
  templateUrl: './students.component.html',
  styleUrl: './students.component.scss',
})
export class AccountingStudents {
  private http = inject(HttpClient);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private base = `${API_URL}/accounting`;
  readonly peso = peso;
  readonly encode = encodeURIComponent;
  readonly date = formatDate;
  readonly initials = initials;
  readonly termStatus = TERM_STATUS;
  readonly txStatus = TX_STATUS;
  readonly statusLabel = (s: string) => STATUS_LABEL[s] ?? s;
  readonly yearLabel = (y: number) => YEAR_LABEL[y] ?? String(y);
  readonly chip = (cls?: string) => CHIP[cls ?? ''] ?? '';

  me = signal<any>(null);
  list = signal<any>(null);
  one = signal<any>(null);
  ledgerTotal = computed(() => {
    const rows: { debit: number; credit: number }[] = this.one()?.ledger ?? [];
    return { dr: rows.reduce((a, r) => a + r.debit, 0), cr: rows.reduce((a, r) => a + r.credit, 0) };
  });
  /** Ledger figure: 2 decimals, walang peso sign (naka-align sa ledger font). */
  /** Pagkatapos ng adjustment/refund/void: ipakita ang mensahe at i-refresh ang student. */
  ledgerSaved(message: string): void { this.ok.set(true); this.msg.set(message); this.loadOne(); }
  fig = (v: number) => (v ?? 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  preview = signal<any>(null);
  msg = signal('');
  ok = signal(true);
  busy = signal(false);
  q = signal('');
  balanceOnly = signal(false);
  courseId = signal('');
  yearLevel = signal('');
  studentStatus = signal('');
  payStatus = signal('');
  readonly payOptions: [string, string][] = [['paid', 'Paid in full'], ['balance', 'With balance'], ['overdue', 'Overdue'], ['approval', 'For approval']];
  options = signal<{ courses: { id: number; code: string; name: string }[]; year_levels: number[]; statuses: string[] }>({ courses: [], year_levels: [], statuses: [] });
  hasFilters = computed(() => !!(this.courseId() || this.yearLevel() || this.studentStatus() || this.payStatus() || this.q().trim()));
  private sid = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  // payment form
  payAmount = signal('');
  payMethod = signal('cash');
  payOr = signal('');
  // assessment form
  sy = signal(schoolYear());
  sem = signal('1');
  year = signal('1');
  lec = signal('0');
  lab = signal('0');
  nstp = signal('0');
  disc = signal('0');
  discName = signal('');
  fillNote = signal('');

  assessed = computed(() => !!this.one()?.assessment);

  constructor() {
    this.http.get(`${this.base}/me`).subscribe((r) => this.me.set(r));
    this.http.get<any>(`${this.base}/students/filters`).subscribe({ next: (r) => this.options.set(r), error: () => undefined });
    this.route.paramMap.subscribe((p) => {
      this.sid = Number(p.get('id') ?? 0);
      this.one.set(null); this.preview.set(null); this.msg.set('');
      this.balanceOnly.set(this.route.snapshot.queryParamMap.get('filter') === 'balance');
      this.sid ? this.loadOne() : this.load();
    });
    this.route.queryParamMap.subscribe((p) => {
      this.balanceOnly.set(p.get('filter') === 'balance');
      if (!this.sid) this.load();
    });
  }

  v = (e: Event) => (e.target as HTMLInputElement).value;
  private fail = (e: any) => { this.busy.set(false); this.ok.set(false); this.msg.set(parseApiErrors(e).general || 'Please check what you entered.'); };

  load(page = 1): void {
    this.http.get(`${this.base}/students`, { params: { ...this.filterParams(), page } })
      .subscribe({ next: (r) => this.list.set(r), error: this.fail });
  }
  /** Mga filter na ipinapadala sa list, CSV at PDF. Walang laman = hindi isasama. */
  filterParams(): Record<string, string | boolean> {
    const p: Record<string, string | boolean> = { q: this.q(), balance_only: this.balanceOnly() };
    if (this.courseId()) p['course_id'] = this.courseId();
    if (this.yearLevel()) p['year_level'] = this.yearLevel();
    if (this.studentStatus()) p['status'] = this.studentStatus();
    if (this.payStatus()) p['pay'] = this.payStatus();
    return p;
  }
  pdfPath(): string {
    const p = this.filterParams();
    return 'students?' + Object.entries(p).map(([k, v]) => `${k === 'q' ? 'q' : k}=${encodeURIComponent(String(v))}`).join('&');
  }
  setCourse(v: string): void { this.courseId.set(v); this.load(); }
  setYear(v: string): void { this.yearLevel.set(v); this.load(); }
  setPay(v: string): void { this.payStatus.set(v); this.load(); }
  setStatus(v: string): void { this.studentStatus.set(v); this.load(); }
  clearFilters(): void { this.courseId.set(''); this.yearLevel.set(''); this.studentStatus.set(''); this.payStatus.set(''); this.q.set(''); this.load(); }

  loadOne(): void {
    this.http.get<any>(`${this.base}/students/${this.sid}`).subscribe({
      next: (r) => { this.one.set(r); this.year.set(String(r.student.year_level || 1)); },
      error: this.fail,
    });
  }
  typing(v: string): void { this.q.set(v); clearTimeout(this.timer); this.timer = setTimeout(() => this.load(), 300); }
  filter(balance: boolean): void { this.router.navigate(['/accounting/students'], { queryParams: balance ? { filter: 'balance' } : {} }); }
  open(id: number): void { this.router.navigate(['/accounting/students', id]); }

  download(): void {
    this.http.get(`${this.base}/students.csv`, { params: this.filterParams(), responseType: 'blob' })
      .subscribe({ next: (b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'students.csv'; a.click(); URL.revokeObjectURL(a.href); }, error: this.fail });
  }

  /** Kusang punan ang units mula sa Curriculum Presets. */
  fillFromCurriculum(): void {
    const s = this.one()?.student;
    if (!s?.course_id) return;
    this.fillNote.set('');
    this.http.get<any>(`${this.base}/presets/lookup`, { params: { course_id: s.course_id, year_level: this.year(), semester: this.sem() } }).subscribe({
      next: (r) => {
        this.lec.set(String(r.lec_units)); this.lab.set(String(r.lab_subjects)); this.nstp.set(String(r.nstp_units));
        this.preview.set(null);
        this.fillNote.set(`Filled from the curriculum: ${r.subject_count} subjects.`);
      },
      error: (e) => this.fillNote.set(parseApiErrors(e).general),
    });
  }

  assess(save: boolean): void {
    if (save && !confirm('Save this assessment to the student’s ledger?')) return;
    this.busy.set(true); this.msg.set('');
    const body = { school_year: this.sy(), semester: +this.sem(), year_level: +this.year(), lec_units: +this.lec(), lab_subjects: +this.lab(),
      nstp_units: +this.nstp(), discount_percent: +this.disc(), discount_name: this.discName(), save };
    this.http.post(`${this.base}/students/${this.sid}/assessment`, body).subscribe({
      next: (r) => {
        this.busy.set(false);
        if (!save) { this.preview.set(r); return; }
        this.preview.set(null); this.ok.set(true); this.msg.set('Assessment saved.'); this.loadOne();
      },
      error: this.fail,
    });
  }

  payFull(): void { this.payAmount.set(String(this.one()?.student.balance ?? '')); }
  pay(): void {
    const amount = +this.payAmount();
    if (!(amount > 0)) { this.ok.set(false); this.msg.set('Enter the amount received.'); return; }
    if (!this.payOr().trim()) { this.ok.set(false); this.msg.set('Enter the official receipt (OR) number.'); return; }
    if (!confirm(`Record ${peso(amount)} (OR ${this.payOr()})?`)) return;
    this.busy.set(true); this.msg.set('');
    this.http.post(`${this.base}/students/${this.sid}/payments`, { amount, or_number: this.payOr().trim(), method: this.payMethod() }).subscribe({
      next: () => { this.busy.set(false); this.ok.set(true); this.msg.set('Payment recorded.'); this.payAmount.set(''); this.payOr.set(''); this.loadOne(); },
      error: this.fail,
    });
  }
}