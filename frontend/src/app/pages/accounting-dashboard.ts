import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../components/app-shell';
import { DASH_CSS } from '../components/dash-styles';
import { AccountingDashboardData, DashboardService } from '../core/dashboard.service';
import { formatDate, monthLabel, peso } from '../core/format';

type Tab = 'overview' | 'payments' | 'balances';

@Component({
  selector: 'app-accounting-dashboard',
  imports: [RouterLink, AppShell],
  template: `
    <app-shell>
      <div class="wrap">
        <div class="head">
          <div>
            <h1>Accounting Dashboard</h1>
            <p class="sub">{{ d()?.currentTerm?.year ?? '-' }} — {{ d()?.currentTerm?.semester ?? '-' }} | Financial overview and payment tracking</p>
          </div>
          <button type="button" class="btn" (click)="load()">Refresh</button>
        </div>

        @if (error()) {
          <div class="card empty">{{ error() }}</div>
        } @else if (d(); as x) {
          <div class="grid4">
            <div class="stat">
              <p class="cap">Total Students</p>
              <p class="val">{{ x.stats.total_students }}</p>
              <p class="xs muted">{{ x.stats.active_students }} active</p>
            </div>
            <div class="stat">
              <p class="cap">Total Collections</p>
              <p class="val green">{{ peso(x.stats.total_payments) }}</p>
              <p class="xs muted">All-time</p>
            </div>
            <div class="stat">
              <p class="cap">Pending Payments</p>
              <p class="val red">{{ peso(x.stats.total_pending) }}</p>
              <p class="xs muted">Outstanding</p>
            </div>
            <div class="stat">
              <p class="cap">Collection Rate</p>
              <p class="val" [class.green]="x.stats.collection_rate >= 50" [class.red]="x.stats.collection_rate < 50">{{ x.stats.collection_rate.toFixed(2) }}%</p>
              <p class="xs muted">Overall efficiency</p>
            </div>
          </div>

          <div class="card pad">
            <div class="between">
              <div>
                <h2>Student Fee Management</h2>
                <p class="xs muted">Assessment and fee tracking overview</p>
              </div>
              <a routerLink="/registrations" class="btn primary small">Registration Approvals
                @if (x.stats.pending_registrations) { <span class="badge b-yellow">{{ x.stats.pending_registrations }}</span> }
              </a>
            </div>
            <div class="grid4">
              <div class="mini"><p class="xs muted">Total Assessments</p><p class="big">{{ x.studentFeeStats.total_assessments }}</p><p class="xs blue">Active enrollments</p></div>
              <div class="mini"><p class="xs muted">Total Assessment</p><p class="big blue">{{ peso(x.studentFeeStats.total_assessment_amount) }}</p><p class="xs muted">Current term</p></div>
              <div class="mini"><p class="xs muted">Pending Assessments</p><p class="big" [class.amber]="x.studentFeeStats.pending_assessments_count > 0">{{ x.studentFeeStats.pending_assessments_count }}</p><p class="xs muted">Outstanding</p></div>
              <div class="mini"><p class="xs muted">Recent Payments</p><p class="big green">{{ peso(x.studentFeeStats.recent_payments_amount) }}</p><p class="xs muted">Last 30 days</p></div>
            </div>
            <div class="grid3 acts">
              <span class="tile off">Create Assessment <span class="soon">Soon</span></span>
              <span class="tile off">View All Students <span class="soon">Soon</span></span>
              <span class="tile off">Outstanding Balance <span class="soon">Soon</span></span>
            </div>
          </div>

          <div class="card">
            <div class="tabs">
              <button type="button" [class.on]="tab() === 'overview'" (click)="tab.set('overview')">Overview</button>
              <button type="button" [class.on]="tab() === 'payments'" (click)="tab.set('payments')">Recent Payments</button>
              <button type="button" [class.on]="tab() === 'balances'" (click)="tab.set('balances')">Outstanding Balances</button>
            </div>
            <div class="pad">
              @switch (tab()) {
                @case ('overview') {
                  <h3 class="sm strong mb">Payment Trends (Last 6 Months)</h3>
                  @if (chart().length) {
                    <div class="bars">
                      @for (m of chart(); track m.label) {
                        <div class="bar-row">
                          <span class="lbl">{{ m.label }}</span>
                          <div class="track"><div class="fill" [style.width.%]="m.pct"></div></div>
                          <span class="num">{{ peso(m.amount, 0) }}</span>
                        </div>
                      }
                    </div>
                  } @else {
                    <p class="empty">No payment data available yet</p>
                  }
                }
                @case ('payments') {
                  @if (x.recentPayments.length) {
                    <div class="rows">
                      @for (p of x.recentPayments; track p.id) {
                        <div class="row" style="padding-left:0;padding-right:0">
                          <div class="l"><p class="name">{{ p.student_name }}</p><p class="xs muted">{{ p.reference }} · {{ date(p.paid_at || p.created_at) }}</p></div>
                          <div class="r"><p class="amt green">+{{ peso(p.amount) }}</p><span class="badge b-green">{{ p.status }}</span></div>
                        </div>
                      }
                    </div>
                  } @else { <p class="empty">No recent payments recorded</p> }
                }
                @case ('balances') {
                  @if (x.studentsWithBalance.length) {
                    <div class="rows">
                      @for (b of x.studentsWithBalance; track b.id) {
                        <div class="row" style="padding-left:0;padding-right:0">
                          <div class="l"><p class="name">{{ b.name }}</p><p class="xs muted">{{ b.account_id }} · {{ b.year_level }}</p></div>
                          <div class="r"><p class="amt red">{{ peso(b.balance) }}</p><span class="badge b-red">Outstanding</span></div>
                        </div>
                      }
                    </div>
                  } @else { <p class="empty"><b>All clear!</b><br />No outstanding balances found</p> }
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
  styles: [
    DASH_CSS,
    `
    .between { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 1rem; }
    .small { padding: .375rem .75rem; font-size: .75rem; }
    .mini { border: 1px solid var(--border); background: var(--muted); border-radius: .75rem; padding: 1rem; }
    .big { font-size: 1.5rem; font-weight: 700; }
    .acts { margin-top: 1rem; } .strong { font-weight: 600; } .mb { margin-bottom: 1rem; }
    .bars { display: flex; flex-direction: column; gap: .625rem; }
    .tabs { display: flex; border-bottom: 1px solid var(--border); background: rgb(0 0 0 / .02); border-radius: 1rem 1rem 0 0; overflow-x: auto; }
    .tabs button { border: 0; background: transparent; padding: .75rem 1.25rem; font: inherit; font-size: .875rem; font-weight: 500; color: var(--muted-foreground); cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; }
    .tabs button:hover { color: var(--foreground); }
    .tabs button.on { color: #1d4ed8; background: #fff; border-bottom-color: #2563eb; }
    .track { flex: 1; }
  `,
  ],
})
export class AccountingDashboard {
  private api = inject(DashboardService);
  readonly peso = peso;
  readonly date = formatDate;

  d = signal<AccountingDashboardData | null>(null);
  error = signal('');
  tab = signal<Tab>('overview');

  chart = computed(() => {
    const t = this.d()?.paymentTrends ?? [];
    const max = Math.max(...t.map((x) => x.total), 1);
    return t.map((x) => ({ label: monthLabel(x.month), amount: x.total, pct: (x.total / max) * 100 }));
  });

  constructor() {
    this.load();
  }

  load(): void {
    this.api.accounting().subscribe({
      next: (r) => {
        this.d.set(r);
        this.error.set('');
      },
      error: () => this.error.set('Could not load the dashboard. Is the backend running?'),
    });
  }
}