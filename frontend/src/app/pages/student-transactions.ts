import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../components/app-shell';
import { DASH_CSS } from '../components/dash-styles';
import { Icon } from '../components/icon';
import { STUDENT_CSS } from '../components/student-styles';
import { parseApiErrors } from '../core/api-errors';
import { formatDate, peso } from '../core/format';
import { CHANNEL, StudentService, TX_STATUS, TxDetail, TxPage, openBlobInTab } from '../core/student.service';

const KIND: Record<string, string> = { payment: 'Payment', charge: 'Charge', refund: 'Refund', adjustment: 'Adjustment' };

/** Transaction History — katumbas ng Transactions/Index.vue + Show.vue ng lumang system. */
@Component({
  selector: 'app-student-transactions',
  imports: [AppShell, Icon, RouterLink],
  template: `
    <app-shell>
      <div class="wrap">
        <div class="hero">
          <div>
            <p class="eyebrow">Student Portal</p>
            <h1>Transaction History</h1>
            <p class="sub">All your payments, charges and their verification status.</p>
          </div>
          <a class="btn red" routerLink="/student/payment"><app-icon name="upload" [size]="16" /> Make Payment</a>
        </div>

        @if (data(); as p) {
          <div class="grid4">
            <div class="stat t-green"><p class="cap">Total Paid</p><p class="val green">{{ peso(p.summary.total_paid) }}</p><p class="xs muted">Verified payments</p></div>
            <div class="stat t-blue"><p class="cap">Awaiting Verification</p><p class="val blue">{{ peso(p.summary.pending_amount) }}</p><p class="xs muted">Pending with accounting</p></div>
            <div class="stat t-red"><p class="cap">Rejected</p><p class="val" [class.red]="p.summary.failed_count > 0">{{ p.summary.failed_count }}</p><p class="xs muted">{{ p.summary.failed_count ? 'Please resubmit with a clearer proof' : 'No rejected payments' }}</p></div>
            <div class="stat t-blue"><p class="cap">Records</p><p class="val">{{ p.summary.count }}</p><p class="xs muted">All transactions</p></div>
          </div>
        }

        <div class="card">
          <div class="filters">
            <input class="ui-input grow" type="search" placeholder="Search reference, OR number or description…" [value]="q()" (input)="onSearch(v($event))" />
            <select class="ui-select" (change)="setKind(v($event))">
              <option value="">All types</option>
              @for (k of kinds; track k[0]) { <option [value]="k[0]">{{ k[1] }}</option> }
            </select>
            <select class="ui-select" (change)="setStatus(v($event))">
              <option value="">All statuses</option>
              @for (s of statuses; track s[0]) { <option [value]="s[0]">{{ s[1] }}</option> }
            </select>
          </div>

          @if (error()) {
            <div class="empty">{{ error() }}</div>
          } @else if (!data()) {
            <div class="empty">Loading…</div>
          } @else if (!data()!.items.length) {
            <div class="scroll-empty"><b>No transactions found</b><br />{{ filtered() ? 'Try changing your filters.' : 'Payments you make will appear here.' }}</div>
          } @else {
            <div class="tbl-wrap" style="border:0;border-radius:0">
              <table class="tbl">
                <thead>
                  <tr><th>Date</th><th>Reference / OR No.</th><th>Description</th><th>Method</th><th class="r">Amount</th><th class="c">Status</th><th class="c"></th></tr>
                </thead>
                <tbody>
                  @for (t of data()!.items; track t.id) {
                    <tr class="click" (click)="open(t.id)">
                      <td>{{ date(t.created_at) }}</td>
                      <td>
                        <span class="mono">{{ t.or_number || t.reference }}</span>
                        @if (t.or_number) { <p class="xs muted mono">{{ t.reference }}</p> }
                      </td>
                      <td>{{ t.description || kind(t.kind) }}</td>
                      <td>{{ channel(t.payment_channel) }}</td>
                      <td class="r"><b>{{ peso(t.amount) }}</b></td>
                      <td class="c"><span class="badge" [class]="'badge ' + status(t.status).cls">{{ status(t.status).label }}</span></td>
                      <td class="c"><button type="button" class="btn blue-soft sm2" (click)="open(t.id); $event.stopPropagation()">View</button></td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <div class="pager">
              <span>{{ data()!.total }} record(s) · Page {{ data()!.page }} of {{ data()!.pages }}</span>
              <div>
                <button type="button" class="btn sm2" [disabled]="data()!.page <= 1" (click)="go(data()!.page - 1)"><app-icon name="chevron-left" [size]="14" /> Prev</button>
                <button type="button" class="btn sm2" [disabled]="data()!.page >= data()!.pages" (click)="go(data()!.page + 1)">Next <app-icon name="chevron-right" [size]="14" /></button>
              </div>
            </div>
          }
        </div>
      </div>

      <!-- Detail drawer -->
      @if (sel(); as t) {
        <div class="overlay" (click)="close()">
          <div class="drawer" (click)="$event.stopPropagation()">
            <div class="d-head">
              <div>
                <p class="xs muted">Transaction</p>
                <h2 class="mono-h">{{ t.or_number || t.reference }}</h2>
              </div>
              <button type="button" class="x" (click)="close()" aria-label="Close"><app-icon name="circle-x" [size]="22" /></button>
            </div>
            <div class="d-body">
              <div class="d-amt">
                <p class="xs">{{ kind(t.kind) }}</p>
                <p class="big">{{ peso(t.amount) }}</p>
                <span class="badge" [class]="'badge ' + status(t.status).cls">{{ status(t.status).label }}</span>
              </div>

              @if (t.status === 'failed') {
                <div class="alert red"><app-icon name="triangle-alert" [size]="18" /><div><p class="t">Payment rejected</p><p>{{ t.rejection_reason || 'Accounting could not verify this payment.' }}</p><p class="xs" style="margin-top:.25rem">You can submit a new payment for the same term.</p></div></div>
              } @else if (t.status === 'awaiting_approval') {
                <div class="alert blue"><app-icon name="clock" [size]="18" /><div><p>Accounting is verifying your proof of payment.</p></div></div>
              } @else if (t.status === 'awaiting_proof') {
                <div class="alert red"><app-icon name="triangle-alert" [size]="18" /><div><p class="t">Proof of payment needed</p><p>Accounting cannot see this payment until you upload your receipt.</p></div></div>
              }

              <div class="kvl">
                <div><span>System Reference</span><b class="mono">{{ t.reference }}</b></div>
                @if (t.or_number) { <div><span>OR Number</span><b class="mono">{{ t.or_number }}</b></div> }
                @if (t.bank_reference) { <div><span>Payment Reference No.</span><b class="mono">{{ t.bank_reference }}</b></div> }
                <div><span>Method</span><b>{{ channel(t.payment_channel) }}</b></div>
                @if (t.term_name) { <div><span>Payment Term</span><b>{{ t.term_name }}</b></div> }
                @if (t.declared_paid_date) { <div><span>Payment Date</span><b>{{ date(t.declared_paid_date) }}</b></div> }
                <div><span>Submitted</span><b>{{ date(t.created_at) }}</b></div>
                @if (t.paid_at) { <div><span>Verified</span><b>{{ date(t.paid_at) }}{{ t.approved_by ? ' by ' + t.approved_by : '' }}</b></div> }
                @if (t.notes) { <div class="full"><span>Notes</span><b>{{ t.notes }}</b></div> }
              </div>

              @if (t.allocation.length) {
                <p class="sec">How this payment was applied</p>
                <div class="alloc">
                  @for (l of t.allocation; track l.term_id) {
                    <div class="al">
                      <div class="alr"><b>{{ l.term_name }}</b><b class="blue">−{{ peso(l.applied) }}</b></div>
                      @if (l.carried_forward > 0) { <p class="xs">↪ {{ peso(l.carried_forward) }} carried forward to <b>{{ l.carried_to_term }}</b></p> }
                      @else if (l.status_after === 'paid') { <p class="xs green">Fully paid</p> }
                      @else { <p class="xs">{{ peso(l.balance_after) }} remaining</p> }
                    </div>
                  }
                </div>
              }

              @if (actionError()) { <div class="alert red"><div>{{ actionError() }}</div></div> }

              <div class="d-actions">
                @if (t.has_proof) { <button type="button" class="btn blue-soft" (click)="viewProof(t.id)">View proof of payment</button> }
                @if (t.status === 'awaiting_proof') {
                  <label class="btn red"><app-icon name="upload" [size]="15" /> {{ busy() ? 'Uploading…' : 'Upload proof' }}<input type="file" accept=".jpg,.jpeg,.png,.pdf" hidden (change)="upload(t.id, $event)" /></label>
                  <button type="button" class="btn outline-red" [disabled]="busy()" (click)="cancel(t.id)">Cancel payment</button>
                }
                @if (t.status === 'paid') { <button type="button" class="btn" (click)="print()">Print receipt</button> }
              </div>
            </div>
          </div>
        </div>
      }
    </app-shell>
  `,
  styles: [
    DASH_CSS,
    STUDENT_CSS,
    `
    .click { cursor: pointer; }
    .overlay { position: fixed; inset: 0; z-index: 50; background: rgb(15 23 42 / .45); display: flex; justify-content: flex-end; }
    .drawer { width: min(30rem, 100%); height: 100%; background: #fff; display: flex; flex-direction: column; box-shadow: -8px 0 24px rgb(0 0 0 / .15); border-left: 4px solid #dc2626; }
    .d-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; padding: 1.25rem 1.5rem; background: linear-gradient(135deg, hsl(220 85% 18%), hsl(215 80% 30%)); color: #fff; }
    .d-head .muted { color: #bfdbfe; } .mono-h { font-size: 1rem; font-weight: 700; font-family: ui-monospace, Menlo, monospace; word-break: break-all; }
    .x { border: 0; background: none; color: #fff; cursor: pointer; opacity: .8; } .x:hover { opacity: 1; }
    .d-body { padding: 1.25rem 1.5rem; display: flex; flex-direction: column; gap: 1rem; overflow-y: auto; }
    .d-amt { text-align: center; padding: 1rem; border-radius: .875rem; background: #eff6ff; border: 1px solid #bfdbfe; display: flex; flex-direction: column; align-items: center; gap: .25rem; }
    .d-amt .big { font-size: 1.875rem; font-weight: 800; color: #1e3a8a; }
    .kvl { display: grid; grid-template-columns: 1fr 1fr; gap: .875rem 1rem; font-size: .875rem; }
    .kvl span { display: block; font-size: .6875rem; text-transform: uppercase; letter-spacing: .05em; color: var(--muted-foreground); margin-bottom: .125rem; }
    .kvl b { font-weight: 600; word-break: break-word; } .kvl .full { grid-column: 1 / -1; }
    .alloc { display: flex; flex-direction: column; gap: .5rem; } .al { border: 1px solid #bfdbfe; background: #eff6ff; border-radius: .625rem; padding: .625rem .75rem; font-size: .875rem; }
    .alr { display: flex; justify-content: space-between; }
    .d-actions { display: flex; flex-wrap: wrap; gap: .5rem; padding-top: .5rem; border-top: 1px solid var(--border); }
    @media print { .overlay { position: static; background: none; } .drawer { width: 100%; box-shadow: none; } .d-actions, .x { display: none; } }
  `,
  ],
})
export class StudentTransactions {
  private api = inject(StudentService);
  readonly peso = peso;
  readonly date = formatDate;
  readonly kinds = Object.entries(KIND);
  readonly statuses = Object.entries(TX_STATUS).map(([k, s]) => [k, s.label] as const);

  data = signal<TxPage | null>(null);
  error = signal('');
  q = signal('');
  kindF = signal('');
  statusF = signal('');
  page = signal(1);
  sel = signal<TxDetail | null>(null);
  busy = signal(false);
  actionError = signal('');
  filtered = computed(() => !!(this.q() || this.kindF() || this.statusF()));
  private timer: ReturnType<typeof setTimeout> | undefined;

  v = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value;
  kind = (k: string) => KIND[k] ?? k;
  channel = (c: string | null) => (c ? CHANNEL[c] ?? c : '—');
  status = (s: string) => TX_STATUS[s] ?? { label: s, cls: 'b-gray' };

  constructor() { this.load(); }

  load(): void {
    this.api.transactions({ page: this.page(), page_size: 15, kind: this.kindF(), status: this.statusF(), q: this.q().trim() }).subscribe({
      next: (r) => { this.data.set(r); this.error.set(''); },
      error: () => this.error.set('Could not load your transactions. Is the backend running?'),
    });
  }
  onSearch(v: string): void { this.q.set(v); clearTimeout(this.timer); this.timer = setTimeout(() => { this.page.set(1); this.load(); }, 350); }
  setKind(v: string): void { this.kindF.set(v); this.page.set(1); this.load(); }
  setStatus(v: string): void { this.statusF.set(v); this.page.set(1); this.load(); }
  go(p: number): void { this.page.set(p); this.load(); }

  open(id: number): void {
    this.actionError.set('');
    this.api.transaction(id).subscribe({ next: (t) => this.sel.set(t), error: () => this.error.set('Could not open this transaction.') });
  }
  close(): void { this.sel.set(null); }
  print(): void { window.print(); }

  viewProof(id: number): void { openBlobInTab(this.api.proof(id), () => this.actionError.set('Could not open the proof of payment.')); }

  upload(id: number, e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { this.actionError.set('The file may not be greater than 5MB.'); return; }
    this.busy.set(true); this.actionError.set('');
    this.api.uploadProof(id, f).subscribe({
      next: () => { this.busy.set(false); this.open(id); this.load(); },
      error: (err: HttpErrorResponse) => { this.busy.set(false); const x = parseApiErrors(err); this.actionError.set(Object.values(x.fields)[0] || x.general); },
    });
  }

  cancel(id: number): void {
    if (!confirm('Cancel this payment? You can submit a new one afterwards.')) return;
    this.busy.set(true); this.actionError.set('');
    this.api.cancel(id).subscribe({
      next: () => { this.busy.set(false); this.close(); this.load(); },
      error: (err: HttpErrorResponse) => { this.busy.set(false); this.actionError.set(parseApiErrors(err).general); },
    });
  }
}