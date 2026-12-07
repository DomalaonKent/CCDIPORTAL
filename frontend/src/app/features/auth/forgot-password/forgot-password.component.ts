import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthLayout } from '../../../shared/components/auth-layout/auth-layout.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { PasswordResetService } from '../services/password-reset.service';

@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Icon],
  templateUrl: './forgot-password.component.html',
  styleUrls: ['./forgot-password.component.scss'],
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