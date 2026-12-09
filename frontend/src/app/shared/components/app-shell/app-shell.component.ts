import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../../../core/auth.service';
import { Icon, IconName } from '../icon/icon.component';

interface SubPage { path: string; label: string }
interface NavItem { label: string; icon: IconName; link?: string; exact?: boolean; sub?: SubPage[] }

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

  /** Sa maliit na screen, sarado muna ang sidebar. */
  closed = signal(typeof window !== 'undefined' && window.innerWidth <= 860);
  menuOpen = signal(false);

  private url = toSignal(
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => this.router.url.split('?')[0].split('#')[0])),
    { initialValue: this.router.url.split('?')[0].split('#')[0] },
  );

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
        return [
          { label: 'Dashboard', icon: 'layout-dashboard', link: '/admin', exact: true },
          { label: 'Registration Approvals', icon: 'clipboard-check', link: '/registrations' },
          { label: 'Users', icon: 'users' },
          { label: 'Student Accounts', icon: 'receipt', link: '/accounting/students' },
          { label: 'Student Archive', icon: 'layers' },
          { label: 'Financial Reports', icon: 'bar-chart', link: '/accounting/reports' },
        ];
      case 'accounting':
        return [
          { label: 'Accounting Dashboard', icon: 'layout-dashboard', link: '/accounting', exact: true },
          { label: 'Student Fee Management', icon: 'receipt', link: '/accounting/students',
            sub: [{ path: '/accounting/transactions', label: 'Transactions' }, { path: '/accounting/due-dates', label: 'Due Dates' }] },
          { label: 'Financial Reports', icon: 'bar-chart', link: '/accounting/reports' },
          { label: 'Fee Settings', icon: 'sliders', link: '/accounting/fees' },
          { label: 'Curriculum Presets', icon: 'layers', link: '/accounting/curriculum-presets' },
          { label: 'Subjects', icon: 'book-open', link: '/accounting/subjects' },
          { label: 'Payment Approvals', icon: 'credit-card', link: '/accounting/payments' },
          { label: 'Registration Approvals', icon: 'clipboard-check', link: '/registrations' },
          { label: 'Notifications', icon: 'bell', link: '/accounting/notifications' },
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
    return !!n.link && (this.matches(u, n.link, n.exact) || !!n.sub?.some((s) => this.matches(u, s.path)));
  };

  /** Dashboard > Page > (Sub page) */
  crumbs = computed(() => {
    const u = this.url();
    const item = this.nav().find((n) => this.isOn(n));
    if (!item) return [];
    const sub = item.sub?.find((s) => this.matches(u, s.path));
    return ['Dashboard', item.label, ...(sub ? [sub.label] : [])].filter((c, i, a) => !(i === 1 && c === a[0]));
  });

  toggle(): void { this.closed.update((v) => !v); }
  /** Sa mobile, isara ang sidebar pagkatapos pumili ng page. */
  picked(): void { this.menuOpen.set(false); if (typeof window !== 'undefined' && window.innerWidth <= 860) this.closed.set(true); }
}