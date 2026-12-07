import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Icon } from '../../../shared/components/icon/icon.component';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { ApprovalService, RegFilter, RegList } from '../services/approval.service';

const TABS: { key: RegFilter; label: string }[] = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];

@Component({
  selector: 'app-registration-approvals',
  imports: [DatePipe, RouterLink, Icon, AppShell],
  templateUrl: './registration-approvals.component.html',
  styleUrls: ['./registration-approvals.component.scss'],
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