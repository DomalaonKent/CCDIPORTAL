import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { AdminDashboardData, DashboardService } from '../../../core/dashboard.service';
import { formatDate, peso } from '../../../core/format';

/** Admin: nagdadagdag/nag-e-edit ng accounting staff; view only sa students, archive at reports. */
@Component({
  selector: 'app-admin-dashboard',
  imports: [RouterLink, AppShell],
  templateUrl: './dashboard.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', './dashboard.component.scss'],
})
export class AdminDashboard {
  private api = inject(DashboardService);
  readonly peso = peso;
  readonly date = formatDate;
  d = signal<AdminDashboardData | null>(null);
  error = signal('');

  constructor() {
    this.api.admin().subscribe({
      next: (r) => this.d.set(r),
      error: () => this.error.set('Could not load the dashboard. Is the backend running?'),
    });
  }
}