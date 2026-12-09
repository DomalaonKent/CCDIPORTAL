import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon, IconName } from '../../../shared/components/icon/icon.component';
import { AccountingDashboardData, DashboardService } from '../../../core/dashboard.service';
import { formatDate, monthLabel, peso } from '../../../core/format';

interface Todo { key: string; icon: IconName; title: string; hint: string; link: string; query?: Record<string, string> }

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-PH')} ${n === 1 ? one : many}`;

/** Accounting Dashboard: unahin ang "ano ang dapat gawin ngayon", saka ang mga numero. */
@Component({
  selector: 'app-accounting-dashboard',
  imports: [RouterLink, AppShell, Icon],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
})
export class AccountingDashboard {
  private api = inject(DashboardService);
  readonly peso = peso;
  readonly date = formatDate;

  d = signal<AccountingDashboardData | null>(null);
  error = signal('');
  loading = signal(true);

  rate = computed(() => Math.min(100, Math.max(0, this.d()?.stats.collection_rate ?? 0)));

  /** Mga bagay na may nakabinbin lang ang ipinapakita. */
  todo = computed<Todo[]>(() => {
    const x = this.d();
    if (!x) return [];
    const regs = x.stats.pending_registrations;
    const pay = x.attention?.payments_to_approve ?? 0;
    const late = x.attention?.overdue_students ?? 0;
    const out: Todo[] = [];
    if (pay) out.push({ key: 'pay', icon: 'credit-card', title: `${plural(pay, 'payment is', 'payments are')} waiting for approval`, hint: 'Check the proof of payment, then approve or reject.', link: '/accounting/payments' });
    if (regs) out.push({ key: 'reg', icon: 'clipboard-check', title: `${plural(regs, 'registration is', 'registrations are')} waiting for review`, hint: 'Review the details and approve the student.', link: '/registrations' });
    if (late) out.push({ key: 'late', icon: 'calendar', title: `${plural(late, 'student has', 'students have')} an overdue payment`, hint: 'See who is behind and send a reminder.', link: '/accounting/students', query: { filter: 'balance' } });
    return out;
  });

  chart = computed(() => {
    const t = this.d()?.paymentTrends ?? [];
    const max = Math.max(...t.map((x) => x.total), 1);
    return t.map((x) => ({ label: monthLabel(x.month).split(' ')[0], full: monthLabel(x.month), amount: x.total, pct: Math.max((x.total / max) * 100, x.total ? 4 : 0) }));
  });

  constructor() { this.load(); }

  load(): void {
    this.loading.set(true);
    this.api.accounting().subscribe({
      next: (r) => { this.d.set(r); this.error.set(''); this.loading.set(false); },
      error: () => { this.error.set('Could not load the dashboard. Check that the backend is running, then try again.'); this.loading.set(false); },
    });
  }
}