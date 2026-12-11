import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { AuthService } from '../../../core/auth.service';
import { formatDate, peso } from '../../../core/format';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';

const KIND: Record<string, string> = { payment: 'Payment', charge: 'Charge' };
const STATUS: Record<string, [string, string]> = {
  paid: ['Paid', 'k-chip--ok'], pending: ['Pending', 'k-chip--warn'], awaiting_proof: ['Needs proof', 'k-chip--warn'],
  awaiting_approval: ['Waiting for approval', 'k-chip--info'], failed: ['Rejected', 'k-chip--bad'], cancelled: ['Cancelled', ''],
};

/** Transactions (lahat) at Due Dates. */
@Component({
  selector: 'app-manage',
  imports: [AppShell, RouterLink, Icon],
  template: `
    <app-shell>
      <div class="k-page">
        <a class="back" routerLink="/accounting/students"><app-icon name="chevron-left" [size]="16" /> Student Fee Management</a>
        <div class="k-head">
          <div>
            <h1>{{ isDue ? 'Due Dates' : 'Transactions' }}</h1>
            <p class="k-sub">{{ isDue ? 'Set when each payment period is due for the current semester.' : 'Every payment and charge recorded for students.' }}</p>
          </div>
        </div>

        @if (msg()) { <p class="note" [class.bad]="!ok()" role="status">{{ msg() }}</p> }

        @if (isDue) {
          <ul class="k-rows">
            @for (t of data(); track t.term_name) {
              <li class="k-row due">
                <div><h3>{{ t.term_name }}</h3><p>{{ t.due_date ? 'Currently due ' + date(t.due_date) : 'No due date yet' }}</p></div>
@if (!isAdmin) {
                <div class="acts">
                  <label class="sr" [attr.for]="'d-' + t.term_name">Due date for {{ t.term_name }}</label>
                  <input [id]="'d-' + t.term_name" #d class="k-input" type="date" [value]="t.due_date || ''" />
                  <button type="button" class="k-btn k-btn--primary" (click)="setDue(t.term_name, d.value)">Save date</button>
                </div>
                }
              </li>
            } @empty { <li class="k-empty">No active payment periods yet. Create an assessment for a student first.</li> }
          </ul>
        } @else {
          <section class="k-box filters" aria-label="Filter transactions">
            <div class="k-field"><label for="t-a">From</label><input id="t-a" #a class="k-input" type="date" [value]="start" /></div>
            <div class="k-field"><label for="t-b">To</label><input id="t-b" #b class="k-input" type="date" [value]="end" /></div>
            <div class="k-field"><label for="t-k">Type</label><select id="t-k" #k class="k-select"><option value="">All</option><option value="payment">Payments</option><option value="charge">Charges</option><option value="refund">Refunds</option><option value="adjustment">Adjustments</option></select></div>
            <div class="k-field grow"><label for="t-q">Search</label><input id="t-q" #q class="k-input" placeholder="Last name, student number or OR" (keyup.enter)="search(a.value, b.value, k.value, q.value)" /></div>
            <button type="button" class="k-btn k-btn--primary" (click)="search(a.value, b.value, k.value, q.value)"><app-icon name="search" [size]="16" /> Search</button>
          </section>

          @if (data(); as p) {
            <p class="k-sub">{{ p.total }} record(s)</p>
            @if (p.items.length) {
              <ul class="k-rows">
                @for (t of p.items; track t.id) {
                  <li class="k-row tx" [style.--tone]="t.kind === 'payment' ? '#16a34a' : t.kind === 'refund' ? '#dc2626' : '#9aa6bd'">
                    <span class="d">{{ date(t.created_at) }}</span>
                    <div class="who"><h3>{{ t.name }}</h3><p>{{ kind(t.kind) }}, {{ t.ref }}</p></div>
                    <span class="amt" [class.ok]="t.kind === 'payment'">{{ t.kind === 'payment' ? '+' : '' }}{{ peso(t.amount) }}</span>
                    <span class="k-chip" [class]="status(t.status)[1]">{{ status(t.status)[0] }}</span>
                  </li>
                }
              </ul>
              <div class="pager">
                <span>Page {{ p.page }} of {{ p.pages }}</span>
                <div><button type="button" class="k-btn k-btn--sm" [disabled]="p.page <= 1" (click)="load(p.page - 1)">Previous</button>
                  <button type="button" class="k-btn k-btn--sm" [disabled]="p.page >= p.pages" (click)="load(p.page + 1)">Next</button></div>
              </div>
            } @else { <div class="k-empty"><b>No transactions found</b>Try a wider date range.</div> }
          } @else { <div class="k-empty">Loading…</div> }
        }
      </div>
    </app-shell>
  `,
  styles: `
    .back { display: inline-flex; align-items: center; gap: .25rem; align-self: flex-start; color: var(--brand); font-weight: 600; font-size: .9375rem; text-decoration: none; }
    .back:hover { text-decoration: underline; }
    .note { padding: .75rem 1rem; border-radius: .75rem; background: var(--ok-soft); color: var(--ok); }
    .note.bad { background: var(--bad-soft); color: var(--bad); }
    .filters { display: flex; flex-wrap: wrap; gap: 1rem; align-items: flex-end; padding: 1rem 1.25rem; }
    .grow { flex: 1; min-width: 14rem; }
    .due { align-items: center; }
    .due .acts { align-items: center; flex-wrap: wrap; }
    .due .k-input { width: 11rem; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    .tx { align-items: center; }
    .tx .d { flex: none; width: 6.5rem; font-size: .875rem; color: var(--muted-foreground); }
    .tx .who { flex: 1; min-width: 0; } .tx .who p { margin: .125rem 0 0; font-size: .8125rem; }
    .amt { font-weight: 700; font-variant-numeric: tabular-nums; } .amt.ok { color: var(--ok); }
    .pager { display: flex; justify-content: space-between; align-items: center; font-size: .9375rem; color: #44516b; }
    .pager div { display: flex; gap: .5rem; }
  `,
})
export class Manage {
  private http = inject(HttpClient);
  /** View only ang admin; accounting lang ang nagpapalit ng due date. */
  readonly isAdmin = inject(AuthService).user()?.role === 'administrator';
  readonly peso = peso;
  readonly date = formatDate;
  readonly isDue = inject(ActivatedRoute).snapshot.data['view'] === 'due';
  readonly kind = (k: string) => KIND[k] ?? k;
  readonly status = (s: string): [string, string] => STATUS[s] ?? [s, ''];
  data = signal<any>(null);
  msg = signal('');
  ok = signal(true);
  end = new Date().toLocaleDateString('en-CA');
  start = this.end.slice(0, 8) + '01';
  private kindFilter = '';
  private q = '';

  constructor() { this.load(); }
  private fail = (e: any) => { this.ok.set(false); this.msg.set(parseApiErrors(e).general || 'Please check what you entered.'); };

  load(page = 1): void {
    const req = this.isDue
      ? this.http.get(`${API_URL}/accounting/due-dates`)
      : this.http.get(`${API_URL}/accounting/transactions`, { params: { start: this.start, end: this.end, kind: this.kindFilter, q: this.q, page } });
    req.subscribe({ next: (r) => this.data.set(r), error: this.fail });
  }
  search(start: string, end: string, kind: string, q: string): void {
    this.start = start; this.end = end; this.kindFilter = kind; this.q = q;
    this.load();
  }
  setDue(term_name: string, due_date: string): void {
    this.http.put(`${API_URL}/accounting/due-dates`, { term_name, due_date }).subscribe({
      next: () => { this.ok.set(true); this.msg.set(`Saved the due date for ${term_name}.`); this.load(); },
      error: this.fail,
    });
  }
}