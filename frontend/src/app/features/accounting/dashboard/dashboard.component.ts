import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { AccountingDashboardData, DashboardService } from '../../../core/dashboard.service';
import { formatDate, monthLabel, peso } from '../../../core/format';

type Tab = 'overview' | 'payments' | 'balances';

@Component({
  selector: 'app-accounting-dashboard',
  imports: [RouterLink, AppShell],
  templateUrl: './dashboard.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', './dashboard.component.scss'],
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