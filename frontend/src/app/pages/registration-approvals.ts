import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../components/icon';
import { AppShell } from '../components/app-shell';
import { ApprovalService, RegFilter, RegList } from '../core/approval.service';

const TABS: { key: RegFilter; label: string }[] = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];

@Component({
  selector: 'app-registration-approvals',
  imports: [DatePipe, RouterLink, Icon, AppShell],
  template: `
    <app-shell>
    <main>
      <div class="top">
        <div>
          <h1>Registration Approvals</h1>
          <p class="sub">Review student sign-ups. Approving creates the student account.</p>
        </div>
        <input class="ui-input search" type="search" placeholder="Search name, email, token…" (input)="onSearch($any($event.target).value)" />
      </div>

      @if (flash()) {
        <div class="flash" role="status"><app-icon name="circle-check" [size]="16" /> {{ flash() }}</div>
      }

      <div class="tabs">
        @for (t of tabs; track t.key) {
          <button type="button" [class.on]="status() === t.key" (click)="setStatus(t.key)">
            {{ t.label }} <span class="pill">{{ data()?.counts?.[t.key] ?? 0 }}</span>
          </button>
        }
      </div>

      <div class="card">
        @if (error()) {
          <p class="empty err">{{ error() }}</p>
        } @else if (loading() && !data()) {
          <p class="empty">Loading…</p>
        } @else if (!data()?.data?.length) {
          <p class="empty">No registrations found.</p>
        } @else {
          <div class="scroll">
            <table>
              <thead>
                <tr><th>Applicant</th><th>Course</th><th>Type</th><th>Submitted</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                @for (r of data()!.data; track r.id) {
                  <tr>
                    <td>
                      <p class="name">{{ r.full_name }}</p>
                      <p class="muted">{{ r.email }}</p>
                    </td>
                    <td>
                      <p>{{ r.course }}</p>
                      <p class="muted">{{ r.year_level }}</p>
                    </td>
                    <td class="cap">{{ r.student_type }}</td>
                    <td class="nowrap">{{ r.submitted_at | date: 'MMM d, y, h:mm a' }}</td>
                    <td><span class="badge" [class]="'badge ' + r.status">{{ r.status_label }}</span></td>
                    <td class="right"><a [routerLink]="['/registrations', r.id]" class="review">Review</a></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="pager">
            <span class="muted">{{ data()!.total }} result(s) · Page {{ data()!.page }} of {{ pages() }}</span>
            <div>
              <button type="button" [disabled]="page() <= 1" (click)="go(page() - 1)">Previous</button>
              <button type="button" [disabled]="page() >= pages()" (click)="go(page() + 1)">Next</button>
            </div>
          </div>
        }
      </div>
    </main>
    </app-shell>
  `,
  styles: `
    main { max-width: 72rem; margin: 0 auto; }
    .top { display: flex; align-items: flex-end; justify-content: space-between; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
    h1 { font-size: 1.25rem; font-weight: 700; }
    .sub { font-size: .875rem; color: var(--muted-foreground); margin-top: .25rem; }
    .search { max-width: 18rem; height: 2.5rem; background: #fff; }
    .flash { display: flex; align-items: center; gap: .5rem; margin-bottom: 1rem; padding: .75rem 1rem; border: 1px solid #bbf7d0; background: #f0fdf4; color: #166534; border-radius: .5rem; font-size: .875rem; }
    .tabs { display: flex; gap: .25rem; margin-bottom: .75rem; flex-wrap: wrap; }
    .tabs button { display: inline-flex; align-items: center; gap: .5rem; border: 1px solid var(--border); background: #fff; border-radius: 9999px; padding: .375rem .875rem; font: inherit; font-size: .875rem; font-weight: 500; cursor: pointer; color: #374151; }
    .tabs button.on { background: var(--primary); border-color: var(--primary); color: #fff; }
    .pill { border-radius: 9999px; background: rgb(0 0 0 / .08); padding: 0 .5rem; font-size: .75rem; }
    .tabs button.on .pill { background: rgb(255 255 255 / .25); }
    .card { background: #fff; border: 1px solid var(--border); border-radius: .75rem; overflow: hidden; box-shadow: 0 1px 2px 0 rgb(0 0 0 / .05); }
    .scroll { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: .875rem; }
    th { text-align: left; padding: .75rem 1rem; font-size: .75rem; text-transform: uppercase; letter-spacing: .05em; color: var(--muted-foreground); background: #f9fafb; border-bottom: 1px solid var(--border); }
    td { padding: .75rem 1rem; border-bottom: 1px solid #f3f4f6; vertical-align: top; }
    tr:last-child td { border-bottom: 0; }
    .name { font-weight: 600; }
    .muted { font-size: .75rem; color: var(--muted-foreground); }
    .cap { text-transform: capitalize; } .nowrap { white-space: nowrap; } .right { text-align: right; }
    .badge { display: inline-block; border-radius: 9999px; padding: .125rem .625rem; font-size: .75rem; font-weight: 600; }
    .badge.pending { background: #fef9c3; color: #854d0e; } .badge.approved { background: #dcfce7; color: #166534; }
    .badge.rejected { background: #fee2e2; color: #991b1b; } .badge.needs_revision { background: #ffedd5; color: #9a3412; }
    .review { display: inline-block; border-radius: .5rem; background: var(--primary); color: #fff; padding: .375rem .875rem; font-size: .8125rem; font-weight: 600; text-decoration: none; }
    .review:hover { opacity: .9; }
    .empty { padding: 2.5rem 1rem; text-align: center; color: var(--muted-foreground); font-size: .875rem; } .err { color: #dc2626; }
    .pager { display: flex; align-items: center; justify-content: space-between; padding: .75rem 1rem; border-top: 1px solid var(--border); }
    .pager button { border: 1px solid var(--border); background: #fff; border-radius: .5rem; padding: .375rem .75rem; margin-left: .5rem; font: inherit; font-size: .8125rem; cursor: pointer; }
    .pager button:disabled { opacity: .4; cursor: default; }
  `,
})
export class RegistrationApprovals {
  private api = inject(ApprovalService);
  readonly tabs = TABS;

  status = signal<RegFilter>('pending');
  page = signal(1);
  search = signal('');
  data = signal<RegList | null>(null);
  loading = signal(false);
  error = signal('');
  flash = signal<string>((history.state?.flash as string) ?? '');

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.load();
  }

  pages(): number {
    const d = this.data();
    return d ? Math.max(1, Math.ceil(d.total / d.per_page)) : 1;
  }

  load(): void {
    this.loading.set(true);
    this.api.list({ status: this.status(), search: this.search(), page: this.page() }).subscribe({
      next: (d) => {
        this.data.set(d);
        this.error.set('');
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Could not load registrations. Is the backend running?');
        this.loading.set(false);
      },
    });
  }

  setStatus(s: RegFilter): void {
    this.status.set(s);
    this.page.set(1);
    this.flash.set('');
    this.load();
  }

  go(p: number): void {
    this.page.set(p);
    this.load();
  }

  onSearch(value: string): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.search.set(value);
      this.page.set(1);
      this.load();
    }, 300);
  }
}