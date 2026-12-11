import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon, IconName } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate } from '../../../core/format';

interface Item {
  key: string; source: 'personal' | 'announcement'; id: number; kind: string; title: string; message: string;
  link: string | null; created_at: string; read: boolean;
}
interface Feed { items: Item[]; unread: number }

/** Tone (kulay sa kaliwa), icon at label ng bawat uri ng abiso. */
const KIND: Record<string, { label: string; icon: IconName; tone: string }> = {
  registration_approved: { label: 'Registration', icon: 'circle-check', tone: '#16a34a' },
  payment_approved: { label: 'Payment approved', icon: 'circle-check', tone: '#16a34a' },
  payment_rejected: { label: 'Payment not approved', icon: 'circle-x', tone: '#d14343' },
  payment_due_soon: { label: 'Due soon', icon: 'clock', tone: '#d99a0b' },
  payment_overdue: { label: 'Overdue', icon: 'triangle-alert', tone: '#d14343' },
  adjustment: { label: 'Adjustment', icon: 'receipt', tone: '#2563eb' },
  refund: { label: 'Refund', icon: 'receipt', tone: '#2563eb' },
  payment_voided: { label: 'Receipt voided', icon: 'triangle-alert', tone: '#d99a0b' },
  payment_due: { label: 'Payment reminder', icon: 'credit-card', tone: '#d99a0b' },
  general: { label: 'Announcement', icon: 'bell', tone: '#9aa6bd' },
};
const TABS: [string, string][] = [['all', 'All'], ['unread', 'Unread'], ['personal', 'For you'], ['announcement', 'Announcements']];

/** Student > Notifications: mga abiso para sa iyo (approval, payment, due date) at announcements ng accounting. */
@Component({
  selector: 'app-student-notifications',
  imports: [AppShell, Icon],
  template: `
    <app-shell>
      <div class="k-page">
        <div class="k-head">
          <div>
            <h1>Notifications</h1>
            <p class="k-sub">Updates about your registration, payments and due dates, plus announcements from the accounting office.</p>
          </div>
          <button type="button" class="k-btn" [disabled]="!(data()?.unread)" (click)="readAll()"><app-icon name="circle-check" [size]="16" /> Mark all as read</button>
        </div>

        <div class="k-seg" role="group" aria-label="Filter notifications">
          @for (t of tabs; track t[0]) {
            <button type="button" [attr.aria-pressed]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }} <span class="n">{{ count(t[0]) }}</span></button>
          }
        </div>

        @if (error()) {
          <div class="k-empty" role="alert"><b>Can’t load notifications</b>{{ error() }}</div>
        } @else if (data()) {
          @if (shown().length) {
            <ul class="k-rows">
              @for (n of shown(); track n.key) {
                <li class="k-row" [class.unread]="!n.read" [style.--tone]="ui(n).tone">
                  <div class="main">
                    <div class="meta">
                      <span class="k-tag"><app-icon [name]="ui(n).icon" [size]="14" /> {{ ui(n).label }}</span>
                      @if (!n.read) { <span class="k-chip k-chip--info">New</span> }
                      <span class="k-hint">{{ date(n.created_at) }}</span>
                    </div>
                    <h3>{{ n.title }}</h3>
                    <p>{{ n.message }}</p>
                  </div>
                  <div class="acts">
                    @if (n.link) { <button type="button" class="k-btn k-btn--sm" (click)="open(n)">View</button> }
                    @if (!n.read) { <button type="button" class="k-btn k-btn--sm" (click)="read(n)">Mark as read</button> }
                  </div>
                </li>
              }
            </ul>
          } @else {
            <div class="k-empty"><b>{{ count('all') ? 'Nothing here' : 'No notifications yet' }}</b>{{ count('all') ? 'Try another tab.' : 'We will tell you here when something happens with your account.' }}</div>
          }
        } @else {
          <div class="k-empty">Loading notifications…</div>
        }
      </div>
    </app-shell>
  `,
  styles: `
    :host { display: block; }
    .main { flex: 1; min-width: 0; }
    .meta { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin: 0 0 .5rem; }
    .main p { margin-top: .25rem; white-space: pre-wrap; }
    .unread { background: #f5f8ff; }
    .unread h3 { font-weight: 800; }
    .acts { align-self: center; }
  `,
})
export class StudentNotifications {
  private http = inject(HttpClient);
  private router = inject(Router);
  readonly tabs = TABS;
  readonly date = formatDate;
  readonly ui = (n: Item) => KIND[n.kind] ?? KIND['general'];

  data = signal<Feed | null>(null);
  error = signal('');
  tab = signal('all');

  count = (t: string): number => {
    const items = this.data()?.items ?? [];
    return t === 'all' ? items.length : t === 'unread' ? items.filter((i) => !i.read).length : items.filter((i) => i.source === t).length;
  };
  shown = computed(() => {
    const items = this.data()?.items ?? [], t = this.tab();
    return t === 'all' ? items : t === 'unread' ? items.filter((i) => !i.read) : items.filter((i) => i.source === t);
  });

  constructor() { this.load(); }

  load(): void {
    this.http.get<Feed>(`${API_URL}/student/notifications`).subscribe({
      next: (r) => { this.data.set(r); this.error.set(''); },
      error: (e) => this.error.set(parseApiErrors(e).general),
    });
  }

  /** Lokal na update agad (hindi na hihintayin ang reload), tapos sabihan ang server. */
  private mark(pred: (i: Item) => boolean): void {
    this.data.update((d) => {
      if (!d) return d;
      const items = d.items.map((i) => (pred(i) ? { ...i, read: true } : i));
      return { items, unread: items.filter((i) => !i.read).length };
    });
    window.dispatchEvent(new Event('ccdi:notifications-changed'));
  }
  read(n: Item): void {
    this.http.post(`${API_URL}/student/notifications/${n.id}/read`, {}).subscribe({ next: () => this.mark((i) => i.key === n.key), error: () => undefined });
  }
  readAll(): void {
    this.http.post(`${API_URL}/student/notifications/read-all`, {}).subscribe({ next: () => this.mark(() => true), error: () => undefined });
  }
  open(n: Item): void {
    if (!n.read) this.read(n);
    if (n.link) this.router.navigateByUrl(n.link);
  }
}