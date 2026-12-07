import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../core/auth.service';

interface NavItem { label: string; link?: string; exact?: boolean }

/** Sidebar + topbar para sa admin / accounting / student (katumbas ng AppLayout ng lumang system). */
@Component({
  selector: 'app-shell',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <aside>
        <a [routerLink]="home()" class="brand">
          <span class="box"><img src="/images/logo.png" alt="" /></span>
          <span>CCDI Account Portal</span>
        </a>
        <nav>
          @for (n of nav(); track n.label) {
            @if (n.link) {
              <a [routerLink]="n.link" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: !!n.exact }">{{ n.label }}</a>
            } @else {
              <span class="off">{{ n.label }} <i>Soon</i></span>
            }
          }
        </nav>
        <div class="user">
          <p class="name">{{ auth.user()?.name }}</p>
          <p class="role">{{ roleLabel() }}</p>
          <button type="button" (click)="auth.logout()">Sign out</button>
        </div>
      </aside>
      <main><ng-content /></main>
    </div>
  `,
  styles: `
    :host { display: block; min-height: 100vh; background: var(--background); }
    .shell { display: grid; grid-template-columns: 16rem 1fr; min-height: 100vh; }
    aside { position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; gap: 1rem; padding: 1rem .75rem; background: #fff; border-right: 1px solid var(--border); }
    .brand { display: flex; align-items: center; gap: .5rem; padding: .25rem .5rem 1rem; font-size: .875rem; font-weight: 700; text-decoration: none; color: var(--foreground); border-bottom: 1px solid var(--border); }
    .box { display: flex; width: 2rem; height: 2rem; align-items: center; justify-content: center; border-radius: .5rem; border: 1px solid var(--border); }
    .box img { width: 1.25rem; height: 1.25rem; object-fit: contain; }
    nav { display: flex; flex-direction: column; gap: .125rem; flex: 1; overflow-y: auto; }
    nav a, nav .off { display: flex; align-items: center; justify-content: space-between; padding: .5rem .75rem; border-radius: .625rem; font-size: .875rem; font-weight: 500; text-decoration: none; color: #374151; }
    nav a:hover { background: var(--muted); }
    nav a.on { background: var(--primary); color: var(--primary-foreground); }
    nav .off { color: #9ca3af; cursor: default; }
    nav i { font-style: normal; font-size: .625rem; font-weight: 700; text-transform: uppercase; background: #f3f4f6; color: #9ca3af; border-radius: 9999px; padding: .0625rem .4rem; }
    .user { border-top: 1px solid var(--border); padding: .75rem .5rem 0; }
    .name { font-size: .875rem; font-weight: 600; } .role { font-size: .75rem; color: var(--muted-foreground); margin-bottom: .5rem; }
    .user button { width: 100%; border: 1px solid var(--border); background: #fff; border-radius: .5rem; padding: .375rem; font: inherit; font-size: .8125rem; cursor: pointer; }
    .user button:hover { background: var(--muted); }
    main { padding: 1.5rem; min-width: 0; }
    @media (max-width: 820px) {
      .shell { grid-template-columns: 1fr; }
      aside { position: static; height: auto; flex-direction: column; }
      nav { flex-direction: row; flex-wrap: wrap; flex: none; }
      main { padding: 1rem; }
    }
  `,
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