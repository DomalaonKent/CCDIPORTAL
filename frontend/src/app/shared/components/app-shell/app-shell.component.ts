import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../../core/auth.service';

interface NavItem { label: string; link?: string; exact?: boolean }

/** Sidebar + topbar para sa admin / accounting / student (katumbas ng AppLayout ng lumang system). */
@Component({
  selector: 'app-shell',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './app-shell.component.html',
  styleUrls: ['./app-shell.component.scss'],
})
export class AppShell {
  auth = inject(AuthService);
  home = computed(() => this.auth.homeFor(this.auth.user()?.role ?? 'student'));
  roleLabel = computed(() => ({ administrator: 'Administrator', accounting: 'Accounting', student: 'Student' })[this.auth.user()?.role ?? 'student']);

  /** Link = meron na sa Angular; walang link = wala pa (Soon). */
  nav = computed<NavItem[]>(() => {
    switch (this.auth.user()?.role) {
      case 'administrator':
        return [
          { label: 'Dashboard', link: '/admin', exact: true },
          { label: 'Registration Approvals', link: '/registrations' },
          { label: 'Users' }, { label: 'Student Overview' }, { label: 'Student Archive' }, { label: 'Financial Reports' },
        ];
      case 'accounting':
        return [
          { label: 'Accounting Dashboard', link: '/accounting', exact: true },
          { label: 'Registration Approvals', link: '/registrations' },
          { label: 'Student Fee Management' }, { label: 'Financial Reports' }, { label: 'Fee Settings' },
          { label: 'Payment Approvals', link: '/accounting/payments' }, { label: 'Notifications' },
        ];
      default:
        return [{ label: 'Dashboard', link: '/student', exact: true }, { label: 'My Account', link: '/student/account' },
          { label: 'Make Payment', link: '/student/payment' }, { label: 'Transaction History', link: '/student/transactions' }];
    }
  });
}