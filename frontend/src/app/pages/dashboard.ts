import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../core/auth.service';

/** Placeholder dashboard na ginagamit ng admin / accounting / student routes. */
@Component({
  selector: 'app-dashboard',
  template: `
    <header>
      <strong>CCDI Portal</strong>
      <span class="who">{{ auth.user()?.name }} · {{ title }}</span>
      <button type="button" (click)="auth.logout()">Sign out</button>
    </header>
    <main>
      <h1>{{ title }} dashboard</h1>
      <p>Logged in as {{ auth.user()?.email }}. Modules will appear here.</p>
    </main>
  `,
  styles: `
    :host { display: block; min-height: 100vh; background: #f6f1e6; color: #0d2350; }
    header { display: flex; align-items: center; gap: 24px; padding: 16px 40px; background: #0d2350; color: #f6f1e6; }
    .who { margin-left: auto; opacity: .85; }
    button { background: #d4a82b; color: #0d2350; border: 0; padding: 8px 16px; cursor: pointer; font-weight: 600; }
    main { padding: 48px 40px; }
    h1 { font-family: Georgia, serif; margin: 0 0 8px; }
  `,
})
export class Dashboard {
  auth = inject(AuthService);
  title: string = inject(ActivatedRoute).snapshot.data['title'] ?? '';
}
