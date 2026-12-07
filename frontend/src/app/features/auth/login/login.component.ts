import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { timeout } from 'rxjs';
import { AppLogo } from '../../../shared/components/app-logo/app-logo.component';
import { Icon, IconName } from '../../../shared/components/icon/icon.component';
import { AuthService, LoginRole } from '../../../core/auth.service';
import { parseApiErrors } from '../../../core/api-errors';

interface RoleOption {
  value: LoginRole;
  label: string;
  icon: IconName;
  accentBg: string;
  accentText: string;
  iconBg: string;
  description: string;
}

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink, AppLogo, Icon],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
})
export class Login {
  private fb = inject(FormBuilder);
  private auth = inject(AuthService);
  private router = inject(Router);

  readonly roleOptions: RoleOption[] = [
    { value: 'admin', label: 'Admin', icon: 'shield', accentBg: '#fef2f2', accentText: '#991b1b', iconBg: '#dc2626', description: 'System administrators and managers' },
    { value: 'accounting', label: 'Accounting', icon: 'briefcase', accentBg: '#eff6ff', accentText: '#1e40af', iconBg: '#2563eb', description: 'Accounting staff and financial officers' },
    { value: 'student', label: 'Student', icon: 'graduation-cap', accentBg: '#f0fdf4', accentText: '#166534', iconBg: '#16a34a', description: 'Students and learners' },
  ];

  year = new Date().getFullYear();
  selectedRole = signal<LoginRole | null>(null);
  currentRole = computed(() => this.roleOptions.find((r) => r.value === this.selectedRole()));
  showPassword = signal(false);
  processing = signal(false);
  errors = signal<{ email?: string; password?: string }>({});

  form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
    remember: [false],
  });

  selectRole(role: LoginRole): void {
    this.selectedRole.set(role);
    this.errors.set({});
  }

  backToRoleSelection(): void {
    this.selectedRole.set(null);
    this.form.controls.password.reset('');
    this.errors.set({});
  }

  submit(): void {
    const role = this.selectedRole();
    if (!role) return;

    const { email, password, remember } = this.form.getRawValue();
    if (!email.trim()) return void this.errors.set({ email: 'The email field is required.' });
    if (this.form.controls.email.invalid) return void this.errors.set({ email: 'Enter a valid email address.' });
    if (!password) return void this.errors.set({ password: 'The password field is required.' });

    this.processing.set(true);
    this.errors.set({});

    this.auth.login(email.trim(), password, role, remember).pipe(timeout(20000)).subscribe({
      next: (res) => {
        this.router
          .navigateByUrl(res.user.must_change_password ? '/change-password' : this.auth.homeFor(res.user.role))
          .finally(() => this.processing.set(false));
      },
      error: (err: HttpErrorResponse | Error) => {
        this.processing.set(false);
        this.form.controls.password.reset('');
        if ((err as Error).name === 'TimeoutError') {
          return void this.errors.set({ email: 'The server is taking too long to respond. Make sure the backend is running, then try again.' });
        }
        const e = parseApiErrors(err as HttpErrorResponse);
        this.errors.set({ email: e.general || Object.values(e.fields)[0] });
      },
    });
  }
}