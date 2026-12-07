import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { AdminDashboardData, DashboardService } from '../../../core/dashboard.service';

@Component({
  selector: 'app-admin-dashboard',
  imports: [RouterLink, AppShell],
  templateUrl: './dashboard.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', './dashboard.component.scss'],
})
export class AdminDashboard {
  private api = inject(DashboardService);
  readonly services = ['Database', 'API', 'Auth', 'Payment Gateway'];
  d = signal<AdminDashboardData | null>(null);
  error = signal('');
  activePct = computed(() => {
    const d = this.d();
    return d && d.total_admins ? (d.active_admins / d.total_admins) * 100 : 0;
  });

  inactivePct = computed(() => {
    const d = this.d();
    return d && d.total_admins ? (d.inactive_admins / d.total_admins) * 100 : 0;
  });

  constructor() {
    this.api.admin().subscribe({
      next: (r) => this.d.set(r),
      error: () => this.error.set('Could not load the dashboard. Is the backend running?'),
    });
  }
}