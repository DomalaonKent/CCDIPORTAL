import { Component, computed, inject, signal } from '@angular/core';
import { AppShell } from '../components/app-shell';
import { RouterLink } from '@angular/router';
import { DASH_CSS } from '../components/dash-styles';
import { STUDENT_CSS } from '../components/student-styles';
import { Icon } from '../components/icon';
import { AuthService } from '../core/auth.service';
import { DashboardService, StudentDashboardData } from '../core/dashboard.service';
import { daysUntil, formatDate, peso } from '../core/format';

type Tone = 'red' | 'amber' | 'green' | 'neutral';
const STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: 'Paid', cls: 'b-green' },
  pending: { label: 'Pending', cls: 'b-yellow' },
  awaiting_approval: { label: 'Awaiting Verification', cls: 'b-blue' },
  failed: { label: 'Failed', cls: 'b-red' },
};
const TYPE: Record<string, string> = { payment: 'Payment', charge: 'Charge', refund: 'Refund', adjustment: 'Adjustment' };

@Component({
  selector: 'app-student-dashboard',
  imports: [AppShell, Icon, RouterLink],
  template: `
    <app-shell>
      <div class="wrap">
        <!-- Welcome banner -->
        <div class="banner">
          <div>
            <p class="b-small">Student Portal</p>
            <h1>Welcome back, {{ auth.user()?.name ?? 'Student' }}</h1>
            <p class="b-sub">Here's your financial overview and important updates</p>
          </div>
          <div class="b-right">
            <p class="b-small">Remaining Balance</p>
            <p class="b-big">{{ peso(stats().remaining_balance) }}</p>
          </div>
        </div>

        @if (error()) {
          <div class="card empty">{{ error() }}</div>
        } @else if (d()) {
          @if (hasAwaiting()) {
            <div class="info"><span class="pulse"></span><p><b>Checking for updates…</b> Your payment is awaiting verification.</p></div>
          }

          <div class="grid4">
            <div class="stat"><p class="cap">Total Assessment</p><p class="val">{{ peso(stats().total_fees) }}</p><p class="xs muted">Current semester</p></div>
            <div class="stat"><p class="cap">Total Paid</p><p class="val green">{{ peso(stats().total_paid) }}</p><p class="xs muted">Current semester</p></div>
            <div class="stat">
              <p class="cap">Remaining</p>
              <p class="val" [class.red]="stats().remaining_balance > 0" [class.green]="stats().remaining_balance === 0">{{ peso(stats().remaining_balance) }}</p>
              <p class="xs muted">Outstanding balance</p>
            </div>
            <div class="stat">
              <p class="cap">Pending Terms</p>
              <p class="val" [class.amber]="stats().pending_charges_count > 0">{{ stats().pending_charges_count }}</p>
              <p class="xs muted">{{ stats().pending_charges_count === 0 ? 'All settled' : 'Awaiting payment' }}</p>
            </div>
          </div>

          <div class="main3">
            <!-- Recent transactions -->
            <div class="card">
              <div class="card-head">
                <h2>Recent Transactions</h2>
                <a class="btn blue-soft sm2" routerLink="/student/transactions">View All</a>
              </div>
              @if (!d()!.recentTransactions.length) {
                <div class="empty"><b>No transactions yet</b><br />Payments you make will appear here</div>
              } @else {
                <div class="rows">
                  @for (t of d()!.recentTransactions; track t.id) {
                    <div class="row">
                      <div class="l">
                        <p class="name">{{ typeLabel(t.type) }}</p>
                        <p class="xs muted"><b>{{ t.or_number ? 'OR No.' : 'Ref' }}</b> {{ t.or_number || t.reference }} · {{ date(t.created_at) }}</p>
                      </div>
                      <div class="r">
                        <p class="amt">{{ peso(t.amount) }}</p>
                        <span class="badge" [class]="'badge ' + status(t.status).cls">{{ status(t.status).label }}</span>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <!-- Right column -->
            <div class="side">
              <div class="card pad">
                <h2 class="mb">Quick Actions</h2>
                <div class="stack">
                  <a class="tile ctr" routerLink="/student/account">View Account</a>
                  <a class="tile ctr pay" routerLink="/student/payment">Make Payment</a>
                  <a class="tile ctr" routerLink="/student/transactions">Transaction History</a>
                </div>
              </div>

              @if (next(); as n) {
                <div class="card">
                  <div class="card-head"><h2>Next Payment Due</h2></div>
                  <div class="pad">
                    <div class="due" [class]="'due ' + n.tone">
                      <div class="due-top">
                        <div>
                          <p class="xs strong2">{{ n.term_name }}</p>
                          <p class="due-amt">{{ peso(n.balance) }}</p>
                        </div>
                        <app-icon [name]="n.tone === 'green' ? 'circle-check' : n.tone === 'neutral' ? 'clock' : 'triangle-alert'" [size]="20" />
                      </div>
                      <div class="due-bottom">
                        <div><p class="xs muted">Due date</p><p class="sm strong2">{{ n.due_date ? date(n.due_date) : 'Not yet set' }}</p></div>
                        @if (n.days !== null) {
                          <span class="pill">{{ n.days >= 0 ? n.days + ' day' + (n.days !== 1 ? 's' : '') + ' left' : (-n.days) + ' day' + (n.days !== -1 ? 's' : '') + ' overdue' }}</span>
                        }
                      </div>
                    </div>
                  </div>
                </div>
              } @else if (d()!.latestAssessment) {
                <div class="card good">
                  <app-icon name="circle-check" [size]="26" />
                  <p class="strong2">Account in Good Standing</p>
                  <p class="xs">All payments are current. No action required.</p>
                </div>
              } @else {
                <div class="card pad">
                  <p class="sm strong2">No assessment yet</p>
                  <p class="xs muted">The Accounting office will assess your fees. They will show up here once ready.</p>
                </div>
              }

              @if (!consistent()) {
                <div class="warn"><b>⚠ Note:</b> There is a discrepancy in your financial data. Please contact the accounting office if this persists.</div>
              }
            </div>
          </div>
        } @else {
          <div class="card empty">Loading…</div>
        }
      </div>
    </app-shell>
  `,
  styles: [
    DASH_CSS,
    STUDENT_CSS,
    `.tile.pay { color: #fff; border: 0; background: linear-gradient(135deg, #b91c1c, #dc2626); } a.tile.pay:hover { background: linear-gradient(135deg, #991b1b, #b91c1c); color: #fff; }
    
    .banner { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; border-radius: 1rem; padding: 1.5rem; color: #fff; box-shadow: 0 4px 6px -1px rgb(0 0 0 / .1);
      background: linear-gradient(135deg, hsl(220 85% 18%) 0%, hsl(215 80% 28%) 60%, hsl(210 75% 35%) 100%); }
    .banner h1 { color: #fff; font-size: 1.5rem; } .b-small { font-size: .75rem; color: #bfdbfe; margin-bottom: .125rem; }
    .b-sub { margin-top: .25rem; font-size: .875rem; color: rgb(219 234 254 / .85); } .b-right { text-align: right; }
    .b-big { font-size: 1.875rem; font-weight: 800; }
    .info { display: flex; align-items: center; gap: .75rem; border: 1px solid #bfdbfe; background: #eff6ff; color: #1e40af; border-radius: .75rem; padding: .75rem 1rem; font-size: .875rem; }
    .pulse { width: .5rem; height: .5rem; border-radius: 9999px; background: #3b82f6; }
    .side { display: flex; flex-direction: column; gap: 1rem; } .mb { margin-bottom: .875rem; }
    .stack { display: flex; flex-direction: column; gap: .625rem; } .ctr { text-align: center; }
    .strong2 { font-weight: 600; }
    .due { border: 1px solid; border-radius: .75rem; padding: 1rem; }
    .due.red { border-color: #fecaca; background: #fef2f2; color: #b91c1c; } .due.amber { border-color: #fde68a; background: #fffbeb; color: #b45309; }
    .due.green { border-color: #a7f3d0; background: #ecfdf5; color: #047857; } .due.neutral { border-color: #e5e7eb; background: #f9fafb; color: #374151; }
    .due-top { display: flex; align-items: flex-start; justify-content: space-between; gap: .5rem; } .due-amt { font-size: 1.5rem; font-weight: 800; }
    .due-bottom { display: flex; align-items: center; justify-content: space-between; margin-top: .75rem; padding-top: .75rem; border-top: 1px solid currentColor; }
    .due-bottom .muted { color: inherit; opacity: .75; } .pill { background: rgb(0 0 0 / .08); border-radius: .5rem; padding: .25rem .625rem; font-size: .75rem; font-weight: 600; }
    .good { display: flex; flex-direction: column; align-items: center; gap: .5rem; padding: 1.5rem; text-align: center; background: #ecfdf5; color: #047857; }
    .warn { border: 1px solid #fcd34d; background: #fffbeb; color: #92400e; border-radius: .75rem; padding: 1rem; font-size: .75rem; }
  `,
  ],
})
export class StudentDashboard {
  auth = inject(AuthService);
  private api = inject(DashboardService);
  readonly peso = peso;
  readonly date = formatDate;

  d = signal<StudentDashboardData | null>(null);
  error = signal('');

  private n = (v: unknown) => { const x = Number(v); return isFinite(x) ? Math.max(0, x) : 0; };

  stats = computed(() => {
    const d = this.d();
    const terms = d?.paymentTerms ?? [];
    return {
      total_fees: this.n(d?.latestAssessment ? d.latestAssessment.total_assessment : d?.stats.total_fees),
      total_paid: this.n(d?.stats.total_paid),
      remaining_balance: terms.length ? this.n(terms.reduce((s, t) => s + (t.balance || 0), 0)) : this.n(d?.stats.remaining_balance),
      pending_charges_count: Math.floor(this.n(d?.stats.pending_charges_count)),
    };
  });

  consistent = computed(() => {
    const d = this.d();
    if (!d || !d.paymentTerms.length) return true;
    const s = this.stats();
    return Math.abs(s.remaining_balance - d.paymentTerms.reduce((a, t) => a + (t.balance || 0), 0)) < 0.01;
  });

  hasAwaiting = computed(() => !!this.d()?.recentTransactions.some((t) => t.status === 'awaiting_approval'));

  next = computed(() => {
    const t = (this.d()?.paymentTerms ?? []).filter((x) => x.balance > 0).sort((a, b) => a.term_order - b.term_order)[0];
    if (!t) return null;
    const days = daysUntil(t.due_date);
    const tone: Tone = days === null ? 'neutral' : days <= 7 ? 'red' : days <= 14 ? 'amber' : 'green';
    return { term_name: t.term_name, balance: t.balance, due_date: t.due_date, days, tone };
  });

  typeLabel(t: string): string { return TYPE[t?.toLowerCase()] ?? (t ? t[0].toUpperCase() + t.slice(1) : '-'); }
  status(s: string): { label: string; cls: string } { return STATUS[s] ?? { label: s || '-', cls: 'b-gray' }; }

  constructor() {
    this.api.student().subscribe({
      next: (r) => this.d.set(r),
      error: () => this.error.set('Could not load your dashboard. Is the backend running?'),
    });
  }
}