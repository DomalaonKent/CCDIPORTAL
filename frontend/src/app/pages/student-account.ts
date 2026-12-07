import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../components/app-shell';
import { DASH_CSS } from '../components/dash-styles';
import { Icon } from '../components/icon';
import { STUDENT_CSS } from '../components/student-styles';
import { daysUntil, formatDate, peso } from '../core/format';
import { AccountData, CHANNEL, TERM_STATUS, TX_STATUS, StudentService, TxPage } from '../core/student.service';

type Tab = 'fees' | 'subjects' | 'history';

/** View Account — katumbas ng Student/AccountOverview.vue ng lumang system. */
@Component({
  selector: 'app-student-account',
  imports: [AppShell, Icon, RouterLink],
  template: `
    <app-shell>
      <div class="wrap">
        @if (error()) {
          <div class="card empty">{{ error() }}</div>
        } @else if (d(); as d) {
          <div class="hero">
            <div>
              <p class="eyebrow">Student Portal</p>
              <h1>My Account Overview</h1>
              <div class="meta">
                <span><b>{{ d.student.name }}</b></span>
                <span>{{ d.student.student_number }}</span>
                <span>{{ d.student.course }} · {{ d.student.year_level }}</span>
                <span>Acct {{ d.student.account_number }}</span>
              </div>
            </div>
            @if (d.stats.remaining_balance > 0) {
              <a class="btn red" routerLink="/student/payment"><app-icon name="upload" [size]="16" /> Make Payment</a>
            }
          </div>

          @if (awaitingProof().length) {
            <div class="alert red">
              <app-icon name="triangle-alert" [size]="20" />
              <div>
                <p class="t">Action required — proof of payment not uploaded</p>
                <p>You have {{ awaitingProof().length }} payment(s) that accounting cannot see yet. Upload your receipt to continue.</p>
              </div>
              <a class="btn red sm2" routerLink="/student/payment">Upload Proof</a>
            </div>
          }
          @if (awaitingApproval().length) {
            <div class="alert blue">
              <span class="pulse"></span>
              <div>
                <p class="t">Checking for updates…</p>
                <p>Your payment is awaiting verification by accounting. This page refreshes automatically.</p>
              </div>
            </div>
          }

          <div class="grid3">
            <div class="stat t-blue">
              <p class="cap">Total Assessment</p>
              <p class="val big blue">{{ peso(d.stats.total_assessment) }}</p>
              @if (d.assessment) { <p class="xs muted">{{ d.assessment.semester }} · {{ d.assessment.school_year }}</p> }
            </div>
            <div class="stat t-green">
              <p class="cap">Total Paid</p>
              <p class="val big green">{{ peso(d.stats.total_paid) }}</p>
              <p class="xs muted">{{ d.stats.paid_count }} payment(s)</p>
            </div>
            <div class="stat t-red">
              <p class="cap">Remaining Balance</p>
              <p class="val big" [class.red]="d.stats.remaining_balance > 0" [class.green]="d.stats.remaining_balance <= 0">{{ peso(d.stats.remaining_balance) }}</p>
              @if (d.stats.remaining_balance <= 0 && d.assessment) { <p class="xs green">✓ Fully paid</p> }
              @else if (d.stats.pending_amount > 0) { <p class="xs muted">{{ peso(d.stats.pending_amount) }} awaiting verification</p> }
            </div>
          </div>

          <div class="card">
            <div class="tabs">
              <button type="button" [class.on]="tab() === 'fees'" (click)="tab.set('fees')">Fees &amp; Assessment</button>
              @if (d.subjects.length) {
                <button type="button" [class.on]="tab() === 'subjects'" (click)="tab.set('subjects')">Enrolled Subjects<span class="count">{{ d.subjects.length }}</span></button>
              }
              <button type="button" [class.on]="tab() === 'history'" (click)="tab.set('history')">Payment History</button>
            </div>

            <div class="pad">
              @if (tab() === 'fees') {
                @if (!d.assessment) {
                  <div class="scroll-empty"><b>No assessment yet</b><br />The accounting office will assess your fees. They will show up here once ready.</div>
                } @else {
                  <p class="sec">Current Assessment</p>
                  <div class="infobox">
                    <div class="kv">
                      <div><span>Assessment No.</span><b>{{ d.assessment.assessment_number }}</b></div>
                      <div><span>School Year</span><b>{{ d.assessment.school_year }}</b></div>
                      <div><span>Semester</span><b>{{ d.assessment.semester }}</b></div>
                      <div><span>Status</span><span class="badge b-green" style="display:inline-flex;color:#047857">{{ d.assessment.status === 'active' ? 'Active' : d.assessment.status }}</span></div>
                    </div>
                  </div>

                  <p class="sec" style="margin-top:1.5rem">Fee Summary</p>
                  <div class="tbl-wrap">
                    <table class="tbl">
                      <tbody>
                        @for (f of breakdown(); track $index) {
                          <tr><td>{{ f.label }}</td><td class="r">{{ peso(f.amount) }}</td></tr>
                        }
                        @if (!breakdown().length) {
                          <tr><td>Tuition Fee</td><td class="r">{{ peso(d.assessment.tuition_fee) }}</td></tr>
                          <tr><td>Other Fees</td><td class="r">{{ peso(d.assessment.other_fees) }}</td></tr>
                        }
                        @if (d.assessment.discount_amount > 0) {
                          <tr><td>Discount{{ d.assessment.discount_name ? ' — ' + d.assessment.discount_name : '' }}</td><td class="r green">−{{ peso(d.assessment.discount_amount) }}</td></tr>
                        }
                        <tr><td><b>Total Assessment</b></td><td class="r"><b class="blue">{{ peso(d.assessment.total_assessment) }}</b></td></tr>
                      </tbody>
                    </table>
                  </div>

                  @if (d.paymentTerms.length) {
                    <p class="sec" style="margin-top:1.5rem"><app-icon name="clock" [size]="14" /> Payment Terms</p>
                    <div class="tbl-wrap">
                      <table class="tbl">
                        <thead>
                          <tr><th>Term</th><th class="r">Amount</th><th class="r">Balance</th><th class="r">Due Date</th><th class="c">Status</th><th class="c">Action</th></tr>
                        </thead>
                        <tbody>
                          @for (t of d.paymentTerms; track t.id) {
                            <tr>
                              <td>
                                {{ t.term_name }}
                                @if (t.remarks) { <p class="xs muted">{{ t.remarks }}</p> }
                              </td>
                              <td class="r">{{ peso(t.amount) }}</td>
                              <td class="r" [class.red]="t.balance > 0" [class.green]="t.balance <= 0"><b>{{ peso(t.balance) }}</b></td>
                              <td class="r">
                                {{ t.due_date ? date(t.due_date) : '—' }}
                                @if (t.balance > 0 && overdue(t.due_date)) { <p class="xs red">⚠ Overdue</p> }
                              </td>
                              <td class="c"><span class="badge" [class]="'badge ' + termStatus(t.status).cls">{{ termStatus(t.status).label }}</span></td>
                              <td class="c">
                                @if (t.balance <= 0) { <span class="badge b-green">Paid ✓</span> }
                                @else if (hasPending(t.id)) { <span class="badge b-blue">Pending</span> }
                                @else if (t.id === firstUnpaid()) { <a class="btn red sm2" [routerLink]="['/student/payment']" [queryParams]="{ term: t.id }">Pay Now</a> }
                                @else { <span class="badge b-gray" title="Pay earlier terms first">Locked</span> }
                              </td>
                            </tr>
                          }
                        </tbody>
                      </table>
                    </div>
                  }
                }
              }

              @if (tab() === 'subjects') {
                <p class="sec">Enrolled Subjects</p>
                <div class="tbl-wrap">
                  <table class="tbl">
                    <thead><tr><th>Code</th><th>Subject</th><th class="r">Lec</th><th class="r">Lab</th><th class="r">Amount</th></tr></thead>
                    <tbody>
                      @for (s of d.subjects; track s.code) {
                        <tr><td class="mono">{{ s.code }}</td><td>{{ s.name }}</td><td class="r">{{ s.lec_units }}</td><td class="r">{{ s.lab_units }}</td><td class="r">{{ peso(s.amount) }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
              }

              @if (tab() === 'history') {
                <div class="head" style="margin-bottom:.75rem">
                  <p class="sec" style="margin:0">Recent Payments</p>
                  <a class="btn blue-soft sm2" routerLink="/student/transactions">View all transactions</a>
                </div>
                @if (!history()?.items?.length) {
                  <div class="scroll-empty"><b>No payments yet</b><br />Payments you make will appear here.</div>
                } @else {
                  <div class="tbl-wrap">
                    <table class="tbl">
                      <thead><tr><th>Date</th><th>Reference</th><th>Method</th><th class="r">Amount</th><th class="c">Status</th></tr></thead>
                      <tbody>
                        @for (t of history()!.items; track t.id) {
                          <tr>
                            <td>{{ date(t.created_at) }}</td>
                            <td><span class="mono">{{ t.or_number || t.reference }}</span>@if (t.term_name) { <p class="xs muted">{{ t.term_name }}</p> }</td>
                            <td>{{ channel(t.payment_channel) }}</td>
                            <td class="r"><b>{{ peso(t.amount) }}</b></td>
                            <td class="c"><span class="badge" [class]="'badge ' + txStatus(t.status).cls">{{ txStatus(t.status).label }}</span></td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              }
            </div>
          </div>
        } @else {
          <div class="card empty">Loading…</div>
        }
      </div>
    </app-shell>
  `,
  styles: [DASH_CSS, STUDENT_CSS],
})
export class StudentAccount {
  private api = inject(StudentService);
  readonly peso = peso;
  readonly date = formatDate;

  d = signal<AccountData | null>(null);
  history = signal<TxPage | null>(null);
  error = signal('');
  tab = signal<Tab>('fees');

  awaitingProof = computed(() => (this.d()?.pendingPayments ?? []).filter((p) => p.status === 'awaiting_proof'));
  awaitingApproval = computed(() => (this.d()?.pendingPayments ?? []).filter((p) => p.status === 'awaiting_approval'));
  firstUnpaid = computed(() => (this.d()?.paymentTerms ?? []).filter((t) => t.balance > 0).sort((a, b) => a.term_order - b.term_order)[0]?.id ?? null);

  /** fee_breakdown galing sa JSONB — pwedeng iba-iba ang hugis, kaya maingat ang pagbasa. */
  breakdown = computed(() =>
    (this.d()?.assessment?.fee_breakdown ?? [])
      .map((f) => ({ label: String(f['name'] ?? f['label'] ?? f['description'] ?? ''), amount: Number(f['amount'] ?? 0) }))
      .filter((f) => f.label),
  );

  hasPending = (termId: number) => (this.d()?.pendingPayments ?? []).some((p) => p.selected_term_id === termId);
  overdue = (due: string | null) => { const n = daysUntil(due); return n !== null && n < 0; };
  termStatus = (s: string) => TERM_STATUS[s] ?? { label: s, cls: 'b-gray' };
  txStatus = (s: string) => TX_STATUS[s] ?? { label: s, cls: 'b-gray' };
  channel = (c: string | null) => (c ? CHANNEL[c] ?? c : '—');

  constructor() {
    this.load();
    // Auto-refresh habang may payment na naghihintay ng verification (kapareho ng lumang system)
    const timer = setInterval(() => { if (this.awaitingApproval().length) this.load(); }, 15000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private load(): void {
    this.api.account().subscribe({
      next: (r) => this.d.set(r),
      error: () => this.error.set('Could not load your account. Is the backend running?'),
    });
    this.api.transactions({ page_size: 8 }).subscribe({ next: (r) => this.history.set(r), error: () => undefined });
  }
}