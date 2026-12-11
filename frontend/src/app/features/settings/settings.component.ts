import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { TextSize, Theme, ThemeService } from '../../core/theme.service';
import { AppShell } from '../../shared/components/app-shell/app-shell.component';

type Tab = 'Profile' | 'Password' | 'Appearance';

@Component({
  selector: 'app-settings',
  imports: [AppShell, ReactiveFormsModule],
  template: `
    <app-shell>
      <div class="k-page">
        <div class="k-head"><div><h1>Settings</h1><p class="k-sub">Manage your account and how the portal looks.</p></div></div>
        <div class="k-seg">
          @for (t of tabs; track t) { <button type="button" [attr.aria-pressed]="tab() === t" (click)="tab.set(t)">{{ t }}</button> }
        </div>

        <section class="k-box pane">
          @switch (tab()) {
            @case ('Profile') {
              <div><span class="k-label">Name</span><b>{{ auth.user()?.name }}</b></div>
              <div><span class="k-label">Email</span><b>{{ auth.user()?.email }}</b></div>
              <div><span class="k-label">Account type</span><b class="cap">{{ auth.user()?.role }}</b></div>
              <p class="k-hint">To correct these details, contact the accounting office or the administrator.</p>
            }
            @case ('Password') {
              <form [formGroup]="form" (ngSubmit)="save()" class="pane form">
                <div class="k-field"><label for="cur">Current password</label><input id="cur" class="k-input" [type]="show() ? 'text' : 'password'" formControlName="current" autocomplete="current-password" /></div>
                <div class="k-field"><label for="new">New password</label><input id="new" class="k-input" [type]="show() ? 'text' : 'password'" formControlName="next" autocomplete="new-password" /><span class="k-hint">8 to 72 characters.</span></div>
                <div class="k-field"><label for="conf">Confirm new password</label><input id="conf" class="k-input" [type]="show() ? 'text' : 'password'" formControlName="confirm" autocomplete="new-password" /></div>
                <label class="check"><input type="checkbox" (change)="show.set(!show())" /> Show passwords</label>
                @if (message()) { <p [class.k-err]="failed()" role="status">{{ message() }}</p> }
                <button type="submit" class="k-btn k-btn--primary" [disabled]="busy() || form.invalid">Save password</button>
              </form>
            }
            @case ('Appearance') {
              <div><span class="k-label">Theme</span>
                <div class="k-pills">@for (o of themes; track o) { <button type="button" class="k-pill cap" [attr.aria-pressed]="look.theme() === o" (click)="look.setTheme(o)">{{ o }}</button> }</div>
              </div>
              <div><span class="k-label">Text size</span>
                <div class="k-pills">@for (o of sizes; track o) { <button type="button" class="k-pill cap" [attr.aria-pressed]="look.textSize() === o" (click)="look.setTextSize(o)">{{ o }}</button> }</div>
              </div>
              <p class="k-hint">Saved on this browser only.</p>
            }
          }
        </section>
      </div>
    </app-shell>
  `,
  styles: `
    .k-seg { align-self: flex-start; }
    .pane { display: flex; flex-direction: column; gap: 1.25rem; padding: 1.5rem; max-width: 34rem; }
    .pane b { display: block; }
    .pane .k-pills { margin-top: .5rem; }
    .form { padding: 0; }
    .check { display: flex; gap: .5rem; align-items: center; font-size: .875rem; }
    .cap { text-transform: capitalize; }
  `,
})
export class Settings {
  auth = inject(AuthService);
  look = inject(ThemeService);
  tabs: Tab[] = ['Profile', 'Password', 'Appearance'];
  themes: Theme[] = ['light', 'dark', 'system'];
  sizes: TextSize[] = ['normal', 'large'];
  tab = signal<Tab>('Profile');
  show = signal(false);
  busy = signal(false);
  failed = signal(false);
  message = signal('');

  form = inject(FormBuilder).nonNullable.group({
    current: ['', Validators.required],
    next: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
    confirm: ['', Validators.required],
  });

  save(): void {
    const { current, next, confirm } = this.form.getRawValue();
    if (next !== confirm) { this.failed.set(true); this.message.set('Passwords do not match.'); return; }
    this.busy.set(true);
    this.auth.changePassword(current, next).subscribe({
      next: () => { this.busy.set(false); this.failed.set(false); this.message.set('Password saved.'); this.form.reset(); },
      error: (e: HttpErrorResponse) => {
        this.busy.set(false); this.failed.set(true);
        this.message.set(typeof e.error?.detail === 'string' ? e.error.detail : 'Could not change password. Please try again.');
      },
    });
  }
}