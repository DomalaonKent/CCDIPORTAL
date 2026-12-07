import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthLayout } from '../components/auth-layout';
import { Icon } from '../components/icon';
import { AuthService } from '../core/auth.service';

function matchPasswords(group: AbstractControl): ValidationErrors | null {
  const a = group.get('newPassword')?.value;
  const b = group.get('confirm')?.value;
  return a && b && a !== b ? { mismatch: true } : null;
}

@Component({
  selector: 'app-change-password',
  imports: [ReactiveFormsModule, AuthLayout, Icon],
  template: `
    <app-auth-layout title="Set a new password"
      [description]="auth.user()?.must_change_password ? 'You are using a temporary password. Please choose your own to continue.' : ''">
      <form [formGroup]="form" (ngSubmit)="submit()" class="stack" novalidate>
        <div class="field">
          <label class="ui-label" for="cur">Current password</label>
          <input id="cur" type="password" class="ui-input" formControlName="currentPassword" autocomplete="current-password" />
        </div>
        <div class="field">
          <label class="ui-label" for="new">New password</label>
          <input id="new" type="password" class="ui-input" formControlName="newPassword" autocomplete="new-password" />
          @if (form.controls.newPassword.touched && form.controls.newPassword.invalid) {
            <p class="field-error">At least 8 characters.</p>
          }
        </div>
        <div class="field">
          <label class="ui-label" for="conf">Confirm new password</label>
          <input id="conf" type="password" class="ui-input" formControlName="confirm" autocomplete="new-password" />
          @if (form.controls.confirm.touched && form.hasError('mismatch')) {
            <p class="field-error">Passwords do not match.</p>
          }
        </div>

        @if (error()) { <p class="field-error" role="alert">{{ error() }}</p> }

        <button type="submit" class="ui-btn ui-btn--primary full" [disabled]="loading()">
          @if (loading()) { <app-icon name="loader" [size]="16" /> }
          Save password
        </button>
        <button type="button" class="signout" (click)="auth.logout()">Sign out</button>
      </form>
    </app-auth-layout>
  `,
  styles: `
    .stack { display: flex; flex-direction: column; gap: 1.25rem; }
    .field { display: grid; gap: .375rem; }
    .full { width: 100%; }
    .signout { border: 0; background: none; font: inherit; font-size: .875rem; color: var(--muted-foreground); text-decoration: underline; cursor: pointer; }
  `,
})
export class ChangePassword {
  private fb = inject(FormBuilder);
  private router = inject(Router);
  auth = inject(AuthService);

  form = this.fb.nonNullable.group(
    {
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72)]],
      confirm: ['', Validators.required],
    },
    { validators: matchPasswords },
  );

  loading = signal(false);
  error = signal('');

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set('');
    const { currentPassword, newPassword } = this.form.getRawValue();

    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        const user = this.auth.user();
        this.router.navigateByUrl(user ? this.auth.homeFor(user.role) : '/login');
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(
          typeof err.error?.detail === 'string' ? err.error.detail : 'Could not change password. Please try again.',
        );
      },
    });
  }
}
