import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthLayout } from '../components/auth-layout';
import { Icon } from '../components/icon';
import { parseApiErrors } from '../core/api-errors';
import { PasswordResetService } from '../core/password-reset.service';

@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Icon],
  template: `
    <app-auth-layout title="Reset password" description="Please enter your new password below">
      @if (done()) {
        <div class="done">
          <span class="check"><app-icon name="circle-check" [size]="28" /></span>
          <p class="strong">Your password has been reset.</p>
          <p class="muted">You can now log in with your new password.</p>
          <a routerLink="/login" class="ui-btn ui-btn--primary full">Back to log in</a>
        </div>
      } @else if (!token || !email) {
        <div class="done">
          <p class="strong">This reset link is incomplete.</p>
          <p class="muted">Please request a new password reset link.</p>
          <a routerLink="/forgot-password" class="ui-btn ui-btn--primary full">Request a new link</a>
        </div>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" class="stack" novalidate>
          @if (general()) {
            <div class="alert" role="alert">
              {{ general() }} <a routerLink="/forgot-password" class="text-link">Request a new link</a>
            </div>
          }
          <div class="field">
            <label class="ui-label" for="email">Email</label>
            <input id="email" type="email" class="ui-input" [value]="email" readonly />
          </div>
          <div class="field">
            <label class="ui-label" for="password">Password</label>
            <input id="password" type="password" class="ui-input" formControlName="password" autocomplete="new-password" placeholder="Password" />
            @if (errors().password) { <p class="field-error">{{ errors().password }}</p> }
          </div>
          <div class="field">
            <label class="ui-label" for="confirm">Confirm Password</label>
            <input id="confirm" type="password" class="ui-input" formControlName="confirm" autocomplete="new-password" placeholder="Confirm password" />
            @if (errors().confirm) { <p class="field-error">{{ errors().confirm }}</p> }
          </div>
          <button type="submit" class="ui-btn ui-btn--primary full" [disabled]="loading()">
            @if (loading()) { <app-icon name="loader" [size]="16" /> }
            Reset password
          </button>
        </form>
      }
    </app-auth-layout>
  `,
  styles: `
    .stack { display: flex; flex-direction: column; gap: 1.25rem; }
    .field { display: grid; gap: .375rem; }
    .full { width: 100%; text-decoration: none; }
    .alert { border-radius: .375rem; background: #fef2f2; padding: .75rem 1rem; font-size: .875rem; color: #dc2626; }
    .done { display: flex; flex-direction: column; align-items: center; gap: .5rem; text-align: center; }
    .check { color: #16a34a; display: inline-flex; }
    .strong { font-weight: 600; }
    .muted { font-size: .875rem; color: var(--muted-foreground); margin-bottom: .75rem; }
  `,
})
export class ResetPassword {
  private fb = inject(FormBuilder);
  private api = inject(PasswordResetService);
  private q = inject(ActivatedRoute).snapshot.queryParamMap;

  token = this.q.get('token') ?? '';
  email = this.q.get('email') ?? '';

  form = this.fb.nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
    confirm: ['', Validators.required],
  });
  loading = signal(false);
  done = signal(false);
  general = signal('');
  errors = signal<{ password?: string; confirm?: string }>({});

  submit(): void {
    const { password, confirm } = this.form.getRawValue();
    this.general.set('');
    if (password.length < 8) return void this.errors.set({ password: 'The password must be at least 8 characters.' });
    if (password !== confirm) return void this.errors.set({ confirm: 'The password confirmation does not match.' });
    this.errors.set({});
    this.loading.set(true);

    this.api.reset({ email: this.email, token: this.token, password, password_confirmation: confirm }).subscribe({
      next: () => {
        this.loading.set(false);
        this.done.set(true);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        const e = parseApiErrors(err);
        this.errors.set({ password: e.fields['password'], confirm: e.fields['password_confirmation'] });
        this.general.set(e.fields['password'] || e.fields['password_confirmation'] ? '' : e.general);
      },
    });
  }
}