import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../../core/auth.service';
import { API_URL } from '../../../core/config';
import { Icon, IconName } from '../icon/icon.component';

interface SubPage { path: string; label: string }
interface NavChild { label: string; link: string }
interface NavItem { label: string; icon: IconName; link?: string; exact?: boolean; sub?: SubPage[]; children?: NavChild[] }

/** Sidebar (dark navy) + rounded content panel para sa admin / accounting / student. */
@Component({
  selector: 'app-shell',
  imports: [RouterLink, Icon],
  templateUrl: './app-shell.component.html',
  styleUrls: ['./app-shell.component.scss'],
})
export class AppShell {
  auth = inject(AuthService);
  private router = inject(Router);
  private http = inject(HttpClient);

  /** Bilang ng hindi pa nababasang abiso ng student (para sa badge ng Notifications). */
  unread = signal(0);
  private refreshUnread = (): void => {
    if (this.auth.user()?.role !== 'student') return;
    this.http.get<{ unread: number }>(`${API_URL}/student/notifications/unread-count`).subscribe({ next: (r) => this.unread.set(r.unread), error: () => undefined });
  };

  /** Mga naghihintay na approval (badge sa Approvals ng accounting). Kusang nag-a-update kada 15 segundo. */
  pending = signal({ payments: 0, registrations: 0 });
  private refreshPending = (): void => {
    if (this.auth.user()?.role !== 'accounting') return;
    this.http.get<{ counts: Record<string, number> }>(`${API_URL}/accounting/payments?status=awaiting_approval&page_size=5`).subscribe({
      next: (r) => {
        const n = r.counts['awaiting_approval'] ?? 0;
        const isNew = n > this.pending().payments;
        this.pending.update((p) => ({ ...p, payments: n }));
        if (isNew) window.dispatchEvent(new Event('ccdi:new-payment'));
      },
      error: () => undefined,
    });
    this.http.get<{ counts: Record<string, number> }>(`${API_URL}/registrations?status=pending&per_page=1`).subscribe({
      next: (r) => this.pending.update((p) => ({ ...p, registrations: r.counts['pending'] ?? 0 })),
      error: () => undefined,
    });
  };
  badgeFor(link: string): number {
    return link === '/accounting/payments' ? this.pending().payments : link === '/registrations' ? this.pending().registrations : 0;
  }
  groupBadge(n: NavItem): number { return (n.children ?? []).reduce((s, c) => s + this.badgeFor(c.link), 0); }

  /** Mobile: nakatago ang menu. Desktop: bukas, o maliit na icon bar (naaalala ang pinili). */
  private mobile = window.matchMedia('(max-width: 860px)');
  closed = signal(this.mobile.matches || localStorage.getItem('ccdi:nav-collapsed') === '1');

  menuOpen = signal(false);

  private url = toSignal(
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => this.router.url.split('?')[0].split('#')[0])),
    { initialValue: this.router.url.split('?')[0].split('#')[0] },
  );

  constructor() {
    const onResize = (): void => this.closed.set(this.mobile.matches || localStorage.getItem('ccdi:nav-collapsed') === '1');
    this.mobile.addEventListener('change', onResize);
    inject(DestroyRef).onDestroy(() => this.mobile.removeEventListener('change', onResize));
    this.refreshUnread();
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(this.refreshUnread);
    window.addEventListener('ccdi:notifications-changed', this.refreshUnread);

    this.refreshPending();
    const timer = setInterval(this.refreshPending, 15000);
    window.addEventListener('ccdi:approvals-changed', this.refreshPending);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      window.removeEventListener('ccdi:approvals-changed', this.refreshPending);
    });
  }

  home = computed(() => this.auth.homeFor(this.auth.user()?.role ?? 'student'));
  roleLabel = computed(() => ({ administrator: 'Administrator', accounting: 'Accounting', student: 'Student' })[this.auth.user()?.role ?? 'student']);
  initials = computed(() => {
    const parts = (this.auth.user()?.name ?? '').trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
  });

  /** Link = meron na sa Angular; walang link = wala pa (Soon). */
  nav = computed<NavItem[]>(() => {
    switch (this.auth.user()?.role) {
      case 'administrator':
        // Admin: nagdadagdag/nag-e-edit lang ng accounting staff at tumitingin (view only) sa students, archive at reports.
        return [
          { label: 'Admin Dashboard', icon: 'layout-dashboard', link: '/admin', exact: true },
          { label: 'Accounting Staff', icon: 'users', link: '/admin/users' },
          { label: 'Student Accounts', icon: 'receipt', link: '/accounting/students',
            sub: [{ path: '/accounting/transactions', label: 'Transactions' }, { path: '/accounting/due-dates', label: 'Due Dates' }] },
          { label: 'Student Archive', icon: 'layers', link: '/accounting/archive' },
          { label: 'Financial Reports', icon: 'bar-chart', link: '/accounting/reports' },
        ];
      case 'accounting':
        return [
          { label: 'Accounting Dashboard', icon: 'layout-dashboard', link: '/accounting', exact: true },
          { label: 'Student Accounts', icon: 'receipt', link: '/accounting/students',
            sub: [{ path: '/accounting/transactions', label: 'Transactions' }, { path: '/accounting/due-dates', label: 'Due Dates' }] },
          { label: 'Student Archive', icon: 'layers', link: '/accounting/archive' },
          { label: 'Assessments', icon: 'clipboard-check', link: '/accounting/assessments',
            sub: [{ path: '/accounting/assessments/new', label: 'New Assessment' }] },
          { label: 'Approvals', icon: 'credit-card', children: [
            { label: 'Payments', link: '/accounting/payments' },
            { label: 'Registrations', link: '/registrations' },
          ] },
          { label: 'Financial Reports', icon: 'bar-chart', link: '/accounting/reports' },
          { label: 'Notifications', icon: 'bell', link: '/accounting/notifications' },
          { label: 'Setup', icon: 'sliders', children: [
            { label: 'Fee Settings', link: '/accounting/fees' },
            { label: 'Scholarships', link: '/accounting/scholarships' },
            { label: 'Curriculum Presets', link: '/accounting/curriculum-presets' },
            { label: 'Subjects', link: '/accounting/subjects' },
          ] },
        ];
      default:
        return [
          { label: 'Dashboard', icon: 'layout-dashboard', link: '/student', exact: true },
          { label: 'My Account', icon: 'receipt', link: '/student/account' },
          { label: 'Make Payment', icon: 'credit-card', link: '/student/payment' },
          { label: 'Transaction History', icon: 'bar-chart', link: '/student/transactions' },
          { label: 'Notifications', icon: 'bell', link: '/student/notifications' },
        ];
    }
  });

  private matches(path: string, link: string, exact?: boolean): boolean {
    return exact ? path === link : path === link || path.startsWith(link + '/');
  }
    isOn = (n: NavItem): boolean => {
    const u = this.url();
    if (n.children) return n.children.some((c) => this.matches(u, c.link));
    return !!n.link && (this.matches(u, n.link, n.exact) || !!n.sub?.some((s) => this.matches(u, s.path)));
  };
  isChildOn = (c: NavChild): boolean => this.matches(this.url(), c.link);

  /** Dropdown groups (Approvals, Setup): open while one of their pages is active, or when toggled by the user. */
  private opened = signal<Record<string, boolean>>({});
  isOpen = (n: NavItem): boolean => this.opened()[n.label] ?? this.isOn(n);
  toggleGroup(n: NavItem): void {
    // Kapag icon bar pa lang, buksan muna ang buong menu para makita ang laman ng group.
    if (this.closed()) { this.toggle(); this.opened.update((o) => ({ ...o, [n.label]: true })); return; }
    this.opened.update((o) => ({ ...o, [n.label]: !this.isOpen(n) })); }

  onSettings = computed(() => this.url() === '/settings');

  /** Dashboard > Page > (Sub page) */
  crumbs = computed(() => {
    const u = this.url();
    if (this.onSettings()) return ['Dashboard', 'Settings'];
    const item = this.nav().find((n) => this.isOn(n));
    if (!item) return [];
    const sub = item.sub?.find((s) => this.matches(u, s.path))?.label ?? item.children?.find((c) => this.matches(u, c.link))?.label;
    return ['Dashboard', item.label, ...(sub ? [sub] : [])].filter((c, i, a) => !(i === 1 && c === a[0]));
  });

  toggle(): void {
    this.closed.update((v) => !v);
    if (!this.mobile.matches) localStorage.setItem('ccdi:nav-collapsed', this.closed() ? '1' : '0');
  }
  /** Sa mobile, isara ang sidebar pagkatapos pumili ng page. */
  picked(): void { this.menuOpen.set(false); if (this.mobile.matches) this.closed.set(true); }
}