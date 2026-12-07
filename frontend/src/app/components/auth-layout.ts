import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppLogo } from './app-logo';

@Component({
  selector: 'app-auth-layout',
  imports: [RouterLink, AppLogo],
  template: `
    <div class="page">
      <div class="inner" [class.wide]="wide()">
        <a routerLink="/" class="logo-link"><app-logo /></a>

        <div class="card" [class.card-wide]="wide()">
          <div class="head">
            <h1>{{ title() }}</h1>
            @if (description()) {
              <p>{{ description() }}</p>
            }
          </div>
          <ng-content />
        </div>

        <p class="copy">© {{ year }} CCDI Account Portal. All rights reserved.</p>
      </div>
    </div>
  `,
  styles: `
    .page {
      display: flex; min-height: 100vh; flex-direction: column; align-items: center; justify-content: center;
      padding: 3rem 1rem;
      background: url('/images/welcome.png') center / cover no-repeat fixed;
    }
    .inner { width: 100%; max-width: 28rem; margin: 0 auto; }
    .inner.wide { max-width: 48rem; }
    .logo-link { display: flex; justify-content: center; margin-bottom: 2rem; text-decoration: none; color: inherit; }
    .card { border: 1px solid var(--border); background: var(--card); border-radius: var(--radius); box-shadow: 0 10px 15px -3px rgb(0 0 0 / .1), 0 4px 6px -4px rgb(0 0 0 / .1); padding: 2rem; }
    .card-wide { padding: 2.5rem; }
    .head { text-align: center; margin-bottom: 1.5rem; }
    h1 { font-size: 1.5rem; line-height: 2rem; font-weight: 700; letter-spacing: -.025em; }
    .head p { margin-top: .5rem; font-size: .875rem; color: var(--muted-foreground); }
    .copy { margin-top: 1.5rem; text-align: center; font-size: .75rem; color: var(--muted-foreground); }
    @media (max-width: 640px) { .card-wide { padding: 1.5rem; } }
  `,
})
export class AuthLayout {
  title = input.required<string>();
  description = input<string>();
  wide = input(false);
  year = new Date().getFullYear();
}
