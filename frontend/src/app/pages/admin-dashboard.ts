import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../components/app-shell';
import { DASH_CSS } from '../components/dash-styles';
import { AdminDashboardData, DashboardService } from '../core/dashboard.service';

@Component({
  selector: 'app-admin-dashboard',
  imports: [RouterLink, AppShell],
  template: `
    <app-shell>
      <div class="wrap">
        <div class="head">
          <div>
            <h1>Admin Dashboard</h1>
            <p class="sub">Welcome to your administration center</p>
          </div>
        </div>

        @if (error()) {
          <div class="card empty">{{ error() }}</div>
        } @else {
          <div class="grid4">
            <div class="stat">
              <p class="cap">Total Admins</p>
              <p class="val">{{ d()?.total_admins ?? 0 }}</p>
              <p class="xs muted">{{ d()?.active_admins ?? 0 }} active</p>
            </div>
            <div class="stat">
              <p class="cap">Total Users</p>
              <p class="val">{{ d()?.total_users ?? 0 }}</p>
              <p class="xs muted">{{ d()?.total_students ?? 0 }} students</p>
            </div>
            <div class="stat">
              <p class="cap">Pending Registrations</p>
              <p class="val" [class.amber]="(d()?.pending_registrations ?? 0) > 0">{{ d()?.pending_registrations ?? 0 }}</p>
              <p class="xs muted">Waiting for review</p>
            </div>
            <div class="stat">
              <p class="cap">System Status</p>
              <p class="val green">Operational</p>
              <p class="xs muted">All systems healthy</p>
            </div>
          </div>

          <div class="grid2">
            <div class="card pad">
              <h2>Quick Actions</h2>
              <p class="xs muted sp">Common administrative tasks</p>
              <div class="grid2 tiles">
                <a routerLink="/registrations" class="tile">Registration Approvals</a>
                <span class="tile off">View Staffs <span class="soon">Soon</span></span>
                <span class="tile off">Manage Notifications <span class="soon">Soon</span></span>
                <span class="tile off">Student Archive <span class="soon">Soon</span></span>
              </div>
            </div>

            <div class="card pad">
              <div class="between">
                <h2>System Status</h2>
                <span class="badge b-green">Real-time</span>
              </div>
              <div class="ok-box">
                <p class="sm strong">All Systems Operational</p>
                <p class="xs">All services are running normally</p>
              </div>
              <div class="svc">
                @for (s of services; track s) {
                  <div class="svc-row"><span><i class="dot"></i>{{ s }}</span><span class="badge b-green">Online</span></div>
                }
              </div>
              <p class="cap sp2">Admin Roles</p>
              <div class="meter"><span>Active Admins</span><b>{{ d()?.active_admins ?? 0 }}</b></div>
              <div class="track"><div class="fill blue-bg" [style.width.%]="activePct()"></div></div>
              <div class="meter"><span>Inactive Admins</span><b>{{ d()?.inactive_admins ?? 0 }}</b></div>
              <div class="track"><div class="fill gray-bg" [style.width.%]="inactivePct()"></div></div>
            </div>
          </div>
        }
      </div>
    </app-shell>
  `,
  styles: [
    DASH_CSS,
    `
    .sp { margin: .25rem 0 1rem; } .sp2 { margin: 1.25rem 0 .5rem; }
    .tiles { gap: .5rem; } .between { display: flex; align-items: center; justify-content: space-between; margin-bottom: 1rem; }
    .strong { font-weight: 600; }
    .ok-box { border: 1px solid #a7f3d0; background: #ecfdf5; border-radius: .75rem; padding: 1rem; color: #065f46; margin-bottom: 1rem; }
    .svc { display: flex; flex-direction: column; gap: .5rem; }
    .svc-row { display: flex; align-items: center; justify-content: space-between; border: 1px solid var(--border); background: var(--muted); border-radius: .75rem; padding: .625rem 1rem; font-size: .875rem; font-weight: 500; }
    .dot { display: inline-block; width: .5rem; height: .5rem; border-radius: 9999px; background: #10b981; margin-right: .625rem; }
    .meter { display: flex; justify-content: space-between; font-size: .875rem; margin: .5rem 0 .25rem; } .meter span { color: var(--muted-foreground); }
    .track { height: .5rem; background: var(--muted); border-radius: 9999px; overflow: hidden; } .fill { height: 100%; border-radius: 9999px; }
    .blue-bg { background: #3b82f6; } .gray-bg { background: #9ca3af; }
  `,
  ],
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