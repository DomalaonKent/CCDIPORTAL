import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate, peso } from '../../../core/format';

interface Row { id: number; student_number: string; name: string; course: string; year_level: number; status: string; balance: number; changed_at: string | null; reason: string | null }
interface Page { items: Row[]; total: number; total_balance: number; owing: number; page: number; pages: number; counts: Record<string, number> }
interface Log { id: number; old_status: string | null; new_status: string; reason: string | null; changed_at: string; changed_by: string | null }
interface Course { id: number; code: string }

const LABEL: Record<string, string> = { active: 'Active', graduated: 'Graduated', dropped: 'Dropped', inactive: 'Inactive', suspended: 'Suspended' };
const TABS: [string, string][] = [['', 'All'], ['graduated', 'Graduated'], ['dropped', 'Dropped'], ['inactive', 'Inactive']];
const CHANGE_TO = ['active', 'graduated', 'dropped', 'inactive', 'suspended'];

@Component({
  selector: 'app-student-archive',
  imports: [AppShell, RouterLink],
  template: `
    <app-shell>
      <div class="k-page">
        <div class="k-head">
          <div>
            <h1>Student archive</h1>
            <p class="k-sub">Graduated, dropped and inactive students. Anyone who still owes money stays here as a collectible until the balance is cleared.</p>
          </div>
        </div>

        @if (data(); as d) {
          <div class="sum">
            <div class="k-box s"><small>Students shown</small><b>{{ d.total }}</b></div>
            <div class="k-box s"><small>With a balance</small><b>{{ d.owing }}</b></div>
            <div class="k-box s"><small>Total uncollected</small><b>{{ peso(d.total_balance) }}</b></div>
          </div>
        }

        <div class="bar">
          <div class="k-seg" role="group" aria-label="Filter by status">
            @for (t of tabs; track t[0]) {
              <button type="button" [attr.aria-pressed]="status() === t[0]" (click)="status.set(t[0]); load(1)">{{ t[1] }}@if (t[0] && data()?.counts?.[t[0]] !== undefined) { ({{ data()?.counts?.[t[0]] }}) }</button>
            }
          </div>
          <select class="k-select" aria-label="Course" (change)="course.set(v($event)); load(1)">
            <option value="">All courses</option>
            @for (c of courses(); track c.id) { <option [value]="c.id">{{ c.code }}</option> }
          </select>
          <label class="chk"><input type="checkbox" [checked]="owing()" (change)="owing.set(!owing()); load(1)" /> With balance only</label>
          <input class="k-input" type="search" placeholder="Search name or student number" aria-label="Search archive" [value]="q()" (input)="q.set(v($event)); load(1)" />
        </div>

        @if (msg()) { <p class="k-hint" role="status">{{ msg() }}</p> }

        @if (loading()) { <p class="k-empty">Loading…</p> }
        @else if (!data()?.items?.length) { <p class="k-empty">No archived students match.</p> }
        @else {
          <ul class="k-rows">
            @for (r of data()!.items; track r.id) {
              <li class="k-row">
                <div class="who">
                  <a [routerLink]="['/accounting/students', r.id]"><b>{{ r.name }}</b></a>
                  <small>{{ r.student_number }}, {{ r.course }}, year {{ r.year_level }}</small>
                  @if (r.reason) { <small>{{ r.changed_at ? date(r.changed_at) + ': ' : '' }}{{ r.reason }}</small> }
                </div>
                <span class="k-status" [class]="'k-status s-' + r.status">{{ label(r.status) }}</span>
                <b class="bal" [class.owes]="r.balance > 0">{{ r.balance > 0 ? peso(r.balance) + ' unpaid' : 'Paid in full' }}</b>
                <div class="btns">
                  <button type="button" class="k-btn k-btn--sm" (click)="openLog(r)" [attr.aria-label]="'Status history of ' + r.name">History</button>
                  @if (canChange()) { <button type="button" class="k-btn k-btn--sm" (click)="openChange(r)" [attr.aria-label]="'Change status of ' + r.name">Change status</button> }
                </div>
              </li>
            }
          </ul>
          @if (data()!.pages > 1) {
            <div class="btns pager">
              <button type="button" class="k-btn k-btn--sm" [disabled]="data()!.page <= 1" (click)="load(data()!.page - 1)">Previous</button>
              <span>Page {{ data()!.page }} of {{ data()!.pages }}</span>
              <button type="button" class="k-btn k-btn--sm" [disabled]="data()!.page >= data()!.pages" (click)="load(data()!.page + 1)">Next</button>
            </div>
          }
        }

        @if (target(); as t) {
          <section class="k-box pane" aria-labelledby="ar-h">
            <h2 id="ar-h" class="k-h2">{{ t.name }}</h2>
            @if (mode() === 'change') {
              <form class="frm" (submit)="$event.preventDefault(); change()">
                <div class="k-field">
                  <label for="ar-s">New status</label>
                  <select id="ar-s" class="k-select" (change)="newStatus.set(v($event))">
                    @for (s of changeTo; track s) { @if (s !== t.status) { <option [value]="s" [selected]="newStatus() === s">{{ label(s) }}</option> } }
                  </select>
                </div>
                <div class="k-field">
                  <label for="ar-r">Reason (required)</label>
                  <input id="ar-r" class="k-input" maxlength="500" [value]="reason()" (input)="reason.set(v($event))" placeholder="Example: Graduated, SY 2025-2026" />
                </div>
                @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
                <div class="btns">
                  <button type="submit" class="k-btn k-btn--primary" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save status' }}</button>
                  <button type="button" class="k-btn" (click)="target.set(null)">Cancel</button>
                </div>
              </form>
            } @else {
              <ol class="log">
                @for (l of log(); track l.id) {
                  <li><b>{{ l.old_status ? label(l.old_status) + ' → ' : '' }}{{ label(l.new_status) }}</b>
                    <small>{{ date(l.changed_at) }}{{ l.changed_by ? ' by ' + l.changed_by : '' }}</small>
                    @if (l.reason) { <span>{{ l.reason }}</span> }</li>
                } @empty { <li>No history yet.</li> }
              </ol>
              <button type="button" class="k-btn" (click)="target.set(null)">Close</button>
            }
          </section>
        }
      </div>
    </app-shell>
  `,
  styles: `
    .sum { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 1rem; margin-bottom: 1rem; }
    .s { padding: 1rem 1.25rem; display: flex; flex-direction: column; }
    .s small { color: var(--muted-foreground); }
    .s b { font-size: 1.5rem; font-variant-numeric: tabular-nums; }
    .bar { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; margin-bottom: 1rem; }
    .bar .k-input { max-width: 18rem; }
    .chk { display: flex; gap: .5rem; align-items: center; }
    .who { display: flex; flex-direction: column; flex: 1; min-width: 14rem; }
    .who small { color: var(--muted-foreground); }
    .k-row { flex-wrap: wrap; gap: .75rem 1.25rem; align-items: center; }
    .bal.owes { color: var(--bad); }
    .btns { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
    .pager { justify-content: center; margin-top: 1rem; }
    .pane { padding: 1.25rem 1.5rem; margin-top: 1rem; display: flex; flex-direction: column; gap: 1rem; }
    .frm { display: flex; flex-direction: column; gap: 1rem; max-width: 28rem; }
    .err { color: var(--bad); }
    .log { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .75rem; }
    .log li { display: flex; flex-direction: column; border-left: 3px solid var(--line); padding-left: .75rem; }
    .log small { color: var(--muted-foreground); }
  `,
})
export class StudentArchive {
  private http = inject(HttpClient);
  private base = `${API_URL}/accounting`;
  readonly tabs = TABS;
  readonly changeTo = CHANGE_TO;
  readonly peso = peso;
  readonly date = formatDate;
  readonly label = (s: string) => LABEL[s] ?? s;
  readonly v = (e: Event) => (e.target as HTMLInputElement).value;

  data = signal<Page | null>(null);
  courses = signal<Course[]>([]);
  me = signal<{ position?: string; role?: string } | null>(null);
  canChange = computed(() => this.me()?.position === 'Accounting Staff');
  loading = signal(true);
  q = signal(''); status = signal(''); course = signal(''); owing = signal(false);
  msg = signal(''); error = signal(''); busy = signal(false);
  target = signal<Row | null>(null);
  mode = signal<'change' | 'log'>('log');
  log = signal<Log[]>([]);
  newStatus = signal('graduated');
  reason = signal('');
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.http.get<{ position?: string; role?: string }>(`${this.base}/me`).subscribe({ next: (m) => this.me.set(m) });
    this.http.get<{ courses: Course[] }>(`${this.base}/students/filters`).subscribe({ next: (f) => this.courses.set(f.courses), error: () => this.courses.set([]) });
    this.load(1);
  }

  load(page: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.loading.set(true);
      const params: Record<string, string | number | boolean> = { page, balance_only: this.owing() };
      if (this.q().trim()) params['q'] = this.q().trim();
      if (this.status()) params['status'] = this.status();
      if (this.course()) params['course_id'] = this.course();
      this.http.get<Page>(`${this.base}/archive`, { params }).subscribe({
        next: (d) => { this.data.set(d); this.loading.set(false); },
        error: (e) => { this.loading.set(false); this.msg.set(parseApiErrors(e).general); },
      });
    }, 200);
  }

  openLog(r: Row): void {
    this.target.set(r); this.mode.set('log'); this.log.set([]);
    this.http.get<Log[]>(`${this.base}/archive/${r.id}/log`).subscribe({ next: (l) => this.log.set(l) });
  }
  openChange(r: Row): void {
    this.target.set(r); this.mode.set('change'); this.error.set(''); this.reason.set('');
    this.newStatus.set(CHANGE_TO.find((s) => s !== r.status) ?? 'active');
  }

  change(): void {
    const t = this.target();
    if (!t || this.busy()) return;
    if (this.reason().trim().length < 3) { this.error.set('Please write a reason.'); return; }
    this.busy.set(true); this.error.set('');
    this.http.post(`${this.base}/students/${t.id}/status`, { status: this.newStatus(), reason: this.reason().trim() }).subscribe({
      next: () => { this.busy.set(false); this.target.set(null); this.msg.set(`${t.name} is now ${this.label(this.newStatus()).toLowerCase()}.`); this.load(this.data()?.page ?? 1); },
      error: (e) => { this.busy.set(false); this.error.set(parseApiErrors(e).general); },
    });
  }
}