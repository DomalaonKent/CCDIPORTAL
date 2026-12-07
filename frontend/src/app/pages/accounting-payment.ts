import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { AppShell } from '../components/app-shell';
import { DASH_CSS } from '../components/dash-styles';
import { Icon } from '../components/icon';
import { STUDENT_CSS } from '../components/student-styles';
import { parseApiErrors } from '../core/api-errors';
import { formatDate, peso } from '../core/format';
import { AccountingPayment, AccountingPaymentPage, CHANNEL, StudentService, TX_STATUS, openBlobInTab } from '../core/student.service';

const TABS: [string, string][] = [
  ['awaiting_approval', 'Awaiting Approval'], ['awaiting_proof', 'Proof Needed'], ['paid', 'Approved'], ['failed', 'Rejected'], ['all', 'All'],
];

/** Payment Approvals — ang accounting ang nagve-verify ng payments na isinumite ng students. */
@Component({
  selector: 'app-accounting-payments',
  imports: [AppShell, Icon],
  template: `
    <app-shell>
      <div class="wrap">
        <div class="hero">
          <div>
            <p class="eyebrow">Accounting</p>
            <h1>Payment Approvals</h1>
            <p class="sub">Check each student's proof of payment, then approve or reject it.</p>
          </div>
        </div>

        <div class="card">
          <div class="tabs">
            @for (t of tabs; track t[0]) {
              <button type="button" [class.on]="status() === t[0]" (click)="setTab(t[0])">
                {{ t[1] }}
                @if (t[0] !== 'all' && count(t[0]) > 0) { <span class="count" [class.r]="t[0] === 'awaiting_approval'">{{ count(t[0]) }}</span> }
              </button>
            }
          </div>
          <div class="filters">
            <input class="ui-input grow" type="search" placeholder="Search student name, number or reference…" (input)="onSearch(v($event))" />
          </div>

          @if (msg()) { <div class="alert" [class.green]="ok()" [class.red]="!ok()" style="margin:1rem 1.25rem 0"><div>{{ msg() }}</div></div> }

          @if (!data()) {
            <div class="empty">Loading…</div>
          } @else if (!data()!.items.length) {
            <div class="scroll-empty"><b>Nothing here</b><br />No payments in this list.</div>
          } @else {
            <div class="tbl-wrap" style="border:0;border-radius:0">
              <table class="tbl">
                <thead>
                  <tr><th>Submitted</th><th>Student</th><th>Term</th><th>Method / Ref No.</th><th class="r">Amount</th><th class="c">Status</th><th class="c">Actions</th></tr>
                </thead>
                <tbody>
                  @for (p of data()!.items; track p.id) {
                    <tr>
                      <td>{{ date(p.created_at) }}</td>
                      <td><b>{{ p.student_name }}</b><p class="xs muted mono">{{ p.student_number }}{{ p.course ? ' · ' + p.course : '' }}</p></td>
                      <td>{{ p.term_name || '—' }}</td>
                      <td>{{ channel(p.payment_channel) }}<p class="xs muted mono">{{ p.bank_reference || '—' }}</p></td>
                      <td class="r"><b>{{ peso(p.amount) }}</b></td>
                      <td class="c"><span class="badge" [class]="'badge ' + st(p.status).cls">{{ st(p.status).label }}</span>@if (p.or_number) { <p class="xs muted mono">{{ p.or_number }}</p> }</td>
                      <td class="c">
                        <div class="acts">
                          @if (p.has_proof) { <button type="button" class="btn blue-soft sm2" (click)="proof(p)">Proof</button> }
                          @if (p.status === 'awaiting_approval') {
                            <button type="button" class="btn primary sm2" [disabled]="busy() === p.id" (click)="approve(p)">{{ busy() === p.id ? '…' : 'Approve' }}</button>
                            <button type="button" class="btn outline-red sm2" [disabled]="busy() === p.id" (click)="startReject(p)">Reject</button>
                          }
                        </div>
                        @if (rejecting() === p.id) {
                          <div class="rej">
                            <input class="ui-input" type="text" maxlength="500" placeholder="Reason (the student will see this)" [value]="reason()" (input)="reason.set(v($event))" />
                            <button type="button" class="btn red sm2" (click)="reject(p)">Confirm</button>
                            <button type="button" class="btn sm2" (click)="rejecting.set(null)">Cancel</button>
                          </div>
                        } @else if (p.status === 'failed' && p.rejection_reason) {
                          <p class="xs red" style="margin-top:.25rem">{{ p.rejection_reason }}</p>
                        }
                      </td>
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
    </app-shell>
  `,
  styles: [
    DASH_CSS,
    STUDENT_CSS,
    `
    .acts { display: inline-flex; gap: .375rem; flex-wrap: wrap; justify-content: center; }
    .rej { display: flex; gap: .375rem; margin-top: .5rem; min-width: 18rem; } .rej .ui-input { height: 2rem; }
  `,
  ],
})
export class AccountingPayments {
  private api = inject(StudentService);
  readonly peso = peso;
  readonly date = formatDate;
  readonly tabs = TABS;

  data = signal<AccountingPaymentPage | null>(null);
  status = signal('awaiting_approval');
  q = signal('');
  page = signal(1);
  busy = signal<number | null>(null);
  rejecting = signal<number | null>(null);
  reason = signal('');
  msg = signal('');
  ok = signal(true);
  private timer: ReturnType<typeof setTimeout> | undefined;

  v = (e: Event) => (e.target as HTMLInputElement).value;
  st = (s: string) => TX_STATUS[s] ?? { label: s, cls: 'b-gray' };
  channel = (c: string | null) => (c ? CHANNEL[c] ?? c : '—');
  count = (s: string) => this.data()?.counts[s] ?? 0;

  constructor() { this.load(); }

  load(): void {
    this.api.payments({ status: this.status(), q: this.q().trim(), page: this.page() }).subscribe({
      next: (r) => this.data.set(r),
      error: () => this.flash('Could not load payments. Is the backend running?', false),
    });
  }
  setTab(s: string): void { this.status.set(s); this.page.set(1); this.rejecting.set(null); this.load(); }
  onSearch(v: string): void { this.q.set(v); clearTimeout(this.timer); this.timer = setTimeout(() => { this.page.set(1); this.load(); }, 350); }
  go(p: number): void { this.page.set(p); this.load(); }
  private flash(m: string, ok: boolean): void { this.msg.set(m); this.ok.set(ok); }

  proof(p: AccountingPayment): void { openBlobInTab(this.api.paymentProof(p.id), () => this.flash('Could not open the proof of payment.', false)); }

  approve(p: AccountingPayment): void {
    if (!confirm(`Approve ${peso(p.amount)} from ${p.student_name}?\n\nThis updates the student's balance and issues an OR number.`)) return;
    this.busy.set(p.id); this.msg.set('');
    this.api.approve(p.id).subscribe({
      next: () => { this.busy.set(null); this.flash(`Approved ${peso(p.amount)} from ${p.student_name}.`, true); this.load(); },
      error: (err: HttpErrorResponse) => { this.busy.set(null); this.flash(parseApiErrors(err).general || 'Could not approve this payment.', false); this.load(); },
    });
  }

  startReject(p: AccountingPayment): void { this.rejecting.set(p.id); this.reason.set(''); }

  reject(p: AccountingPayment): void {
    const reason = this.reason().trim();
    if (reason.length < 3) { this.flash('Please enter a reason for rejecting.', false); return; }
    this.busy.set(p.id); this.msg.set('');
    this.api.reject(p.id, reason).subscribe({
      next: () => { this.busy.set(null); this.rejecting.set(null); this.flash(`Rejected the payment of ${p.student_name}.`, true); this.load(); },
      error: (err: HttpErrorResponse) => { this.busy.set(null); this.flash(parseApiErrors(err).general || 'Could not reject this payment.', false); this.load(); },
    });
  }
}