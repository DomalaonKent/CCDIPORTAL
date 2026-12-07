import { Component, computed, inject, signal } from '@angular/core';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { RouterLink } from '@angular/router';
import { Icon } from '../../../shared/components/icon/icon.component';
import { AuthService } from '../../../core/auth.service';
import { DashboardService, StudentDashboardData } from '../../../core/dashboard.service';
import { daysUntil, formatDate, peso } from '../../../core/format';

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
  templateUrl: './dashboard.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss', './dashboard.component.scss'],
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