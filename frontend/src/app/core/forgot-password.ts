import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthLayout } from '../components/auth-layout';
import { Icon } from '../components/icon';
import { parseApiErrors } from '../core/api-errors';
import { PasswordResetService } from '../core/password-reset.service';

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Icon],
  template: `
    <app-auth-layout title="Forgot password" description="Enter your email to receive a password reset link">
      @if (message()) {
        <div class="ok" role="status">{{ message() }}</div>
      }
      <form [formGroup]="form" (ngSubmit)="submit()" class="stack" novalidate>
        @if (error()) {
          <div class="alert" role="alert">{{ error() }}</div>
        }
        <div class="field">
          <label class="ui-label" for="email">Email address</label>
          <input id="email" type="email" class="ui-input" formControlName="email" placeholder="email@example.com" autocomplete="off" />
        </div>
        <button type="submit" class="ui-btn ui-btn--primary full" [disabled]="loading()">
          @if (loading()) { <app-icon name="loader" [size]="16" /> }
          Email password reset link
        </button>
      </form>
      <p class="back">Or, return to <a routerLink="/login" class="text-link">log in</a></p>
    </app-auth-layout>
  `,
  styles: `
    .stack { display: flex; flex-direction: column; gap: 1.25rem; }
    .field { display: grid; gap: .375rem; }
    .full { width: 100%; }
    .ok { margin-bottom: 1rem; text-align: center; font-size: .875rem; font-weight: 500; color: #16a34a; }
    .alert { border-radius: .375rem; background: #fef2f2; padding: .75rem 1rem; font-size: .875rem; color: #dc2626; }
    .back { margin-top: 1.25rem; text-align: center; font-size: .875rem; color: var(--muted-foreground); }
  `,
})
export class ForgotPassword {
  private fb = inject(FormBuilder);
  private api = inject(PasswordResetService);

  form = this.fb.nonNullable.group({ email: ['', [Validators.required, Validators.email]] });
  loading = signal(false);
  message = signal('');
  error = signal('');

  submit(): void {
    const email = this.form.controls.email.value.trim();
    this.message.set('');
    if (!email || this.form.controls.email.invalid) {
      this.error.set('Enter a valid email address.');
      return;
    }
    this.error.set('');
    this.loading.set(true);
    this.api.forgot(email).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.message.set(res.message);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        const e = parseApiErrors(err);
        this.error.set(e.general || e.fields['email'] || 'Something went wrong. Please try again.');
      },
    });
  }
}