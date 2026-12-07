import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthLayout } from '../../../shared/components/auth-layout/auth-layout.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { AuthService } from '../../../core/auth.service';

function matchPasswords(group: AbstractControl): ValidationErrors | null {
  const a = group.get('newPassword')?.value;
  const b = group.get('confirm')?.value;
  return a && b && a !== b ? { mismatch: true } : null;
}

@Component({
  selector: 'app-change-password',
  imports: [ReactiveFormsModule, AuthLayout, Icon],
  templateUrl: './change-password.component.html',
  styleUrls: ['./change-password.component.scss'],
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
