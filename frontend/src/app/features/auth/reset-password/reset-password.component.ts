import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthLayout } from '../../../shared/components/auth-layout/auth-layout.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { PasswordResetService } from '../services/password-reset.service';

@Component({
  selector: 'app-reset-password',
  imports: [ReactiveFormsModule, RouterLink, AuthLayout, Icon],
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.scss'],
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