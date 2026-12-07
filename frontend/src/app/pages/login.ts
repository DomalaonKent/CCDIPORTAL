import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { timeout } from 'rxjs';
import { AppLogo } from '../components/app-logo';
import { Icon, IconName } from '../components/icon';
import { AuthService, LoginRole } from '../core/auth.service';
import { parseApiErrors } from '../core/api-errors';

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
  template: `
    <div class="page">
      <div class="wrap">
        <div class="logo"><app-logo /></div>

        <div class="card">
          @if (!selectedRole()) {
            <!-- ROLE SELECTION -->
            <div class="head center">
              <h1>Welcome to CCDI Portal</h1>
              <p class="sub">Select your role to get started</p>
            </div>
            <div class="roles">
              @for (role of roleOptions; track role.value) {
                <button type="button" class="role" [style.background]="role.accentBg" (click)="selectRole(role.value)">
                  <div class="role-icon" [style.background]="role.iconBg"><app-icon [name]="role.icon" [size]="18" /></div>
                  <div class="role-text">
                    <p class="role-label">{{ role.label }}</p>
                    <p class="role-desc">{{ role.description }}</p>
                  </div>
                  <span class="chev"><app-icon name="chevron-right-sm" [size]="16" /></span>
                </button>
              }
            </div>
            <div class="foot">
              Don't have an account?
              <a routerLink="/register" class="text-link signup">Sign up as Student</a>
            </div>
          } @else {
            <!-- LOGIN FORM -->
            <div class="head left">
              <h1>Log in as {{ currentRole()?.label }}</h1>
              <p class="sub tight">Enter your credentials to continue</p>
            </div>

            <div class="badge" [style.background]="currentRole()?.accentBg" [style.border-color]="currentRole()?.iconBg + '40'">
              <div class="badge-left">
                <div class="badge-icon" [style.background]="currentRole()?.iconBg">
                  <app-icon [name]="currentRole()!.icon" [size]="16" />
                </div>
                <div>
                  <p class="badge-small">Logging in as</p>
                  <p class="badge-role" [style.color]="currentRole()?.accentText">{{ currentRole()?.label }}</p>
                </div>
              </div>
              <button type="button" class="back-icon" (click)="backToRoleSelection()" aria-label="Back">
                <app-icon name="arrow-left" [size]="15" />
              </button>
            </div>

            <form [formGroup]="form" (ngSubmit)="submit()" class="form" novalidate>
              <div class="field">
                <label for="email" class="flabel">Email address</label>
                <input id="email" type="email" formControlName="email" autocomplete="email" class="inp" />
                @if (errors().email) { <p class="field-error">{{ errors().email }}</p> }
              </div>

              <div class="field">
                <div class="label-row">
                  <label for="password" class="flabel">Password</label>
                  <a routerLink="/forgot-password" class="forgot">Forgot password?</a>
                </div>
                <div class="pw">
                  <input id="password" [type]="showPassword() ? 'text' : 'password'" formControlName="password"
                         autocomplete="current-password" class="inp inp-pw" />
                  <button type="button" class="eye" (click)="showPassword.set(!showPassword())"
                          [attr.aria-label]="showPassword() ? 'Hide password' : 'Show password'">
                    <app-icon [name]="showPassword() ? 'eye' : 'eye-off'" [size]="16" />
                  </button>
                </div>
                @if (errors().password) { <p class="field-error">{{ errors().password }}</p> }
              </div>

              <div class="remember">
                <input id="remember" type="checkbox" formControlName="remember" />
                <label for="remember">Remember me</label>
              </div>

              <button type="submit" class="submit" [disabled]="processing()"
                      [style.background]="'linear-gradient(135deg, ' + currentRole()?.iconBg + ' 0%, ' + currentRole()?.iconBg + 'cc 100%)'">
                @if (processing()) { <app-icon name="loader" [size]="16" /> }
                Log in
              </button>

              <p class="back-link">
                <button type="button" (click)="backToRoleSelection()">← Back to role selection</button>
              </p>
            </form>
          }
        </div>

        <p class="copy">© {{ year }} CCDI Account Portal. All rights reserved.</p>
      </div>
    </div>
  `,
  styles: `
    .page {
      display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 3rem 1rem;
      background: url('/images/login.png') center / cover no-repeat;
    }
    .wrap { width: 100%; max-width: 24rem; }
    .logo { display: flex; justify-content: center; margin-bottom: 2rem; }
    .card { overflow: hidden; border-radius: 1rem; background: #fff; border: 1px solid #e8edf5; box-shadow: 0 20px 25px -5px rgb(0 0 0 / .1), 0 8px 10px -6px rgb(0 0 0 / .1); }

    .head { padding: 1.5rem 1.5rem 1rem; }
    .head.center { text-align: center; }
    .head.left { padding-bottom: .5rem; }
    h1 { font-size: 1.25rem; line-height: 1.75rem; font-weight: 700; color: #111827; }
    .sub { margin-top: .25rem; font-size: .875rem; color: #6b7280; }
    .sub.tight { margin-top: .125rem; }

    .roles { display: flex; flex-direction: column; gap: .625rem; padding: 0 1.5rem 1.5rem; }
    .role {
      display: flex; width: 100%; align-items: center; gap: .875rem; padding: .875rem; text-align: left; cursor: pointer;
      border: 1px solid transparent; border-radius: .75rem; transition: all .15s;
    }
    .role:hover { transform: scale(1.01); box-shadow: 0 1px 2px 0 rgb(0 0 0 / .05); }
    .role-icon { display: flex; width: 2.5rem; height: 2.5rem; flex-shrink: 0; align-items: center; justify-content: center; border-radius: .75rem; color: #fff; }
    .role-text { flex: 1; }
    .role-label { font-size: .875rem; font-weight: 600; color: #111827; }
    .role-desc { font-size: .75rem; color: #6b7280; }
    .chev { display: inline-flex; color: #9ca3af; transition: transform .15s; }
    .role:hover .chev { transform: translateX(2px); }

    .foot { border-top: 1px solid #f3f4f6; padding: 1rem 1.5rem; text-align: center; font-size: .875rem; color: #6b7280; }
    .signup { font-weight: 500; color: #2563eb; }

    .badge { display: flex; align-items: center; justify-content: space-between; margin: 1rem 1.5rem 0; padding: .75rem; border-radius: .75rem; border: 1.5px solid; }
    .badge-left { display: flex; align-items: center; gap: .75rem; }
    .badge-icon { display: flex; width: 2rem; height: 2rem; align-items: center; justify-content: center; border-radius: .5rem; color: #fff; }
    .badge-small { font-size: .75rem; color: #6b7280; }
    .badge-role { font-size: .875rem; font-weight: 600; }
    .back-icon { display: flex; width: 1.75rem; height: 1.75rem; align-items: center; justify-content: center; border: 0; border-radius: .5rem; background: transparent; color: #9ca3af; cursor: pointer; transition: all .15s; }
    .back-icon:hover { background: rgb(255 255 255 / .7); color: #4b5563; }

    .form { display: flex; flex-direction: column; gap: 1rem; padding: 1.25rem 1.5rem; }
    .field { display: flex; flex-direction: column; gap: .375rem; }
    .flabel { font-size: .875rem; font-weight: 500; color: #374151; line-height: 1; }
    .inp {
      width: 100%; height: 2.5rem; border: 1px solid #e5e7eb; border-radius: .75rem; background: #f9fafb;
      padding: .25rem .75rem; font: inherit; font-size: .875rem; outline: none; box-shadow: 0 1px 2px 0 rgb(0 0 0 / .05);
      transition: box-shadow .15s, border-color .15s, background .15s;
    }
    .inp:focus { background: #fff; border-color: var(--ring); box-shadow: 0 0 0 3px hsl(220 90% 40% / .5); }
    .inp-pw { padding-right: 2.5rem; }
    .label-row { display: flex; align-items: center; justify-content: space-between; }
    .forgot { font-size: .75rem; color: #2563eb; text-decoration: none; }
    .forgot:hover { text-decoration: underline; }
    .pw { position: relative; }
    .eye { position: absolute; right: .75rem; top: 50%; transform: translateY(-50%); display: flex; border: 0; background: transparent; color: #9ca3af; cursor: pointer; padding: 0; }
    .eye:hover { color: #4b5563; }

    .remember { display: flex; align-items: center; gap: .5rem; }
    .remember input { width: 1rem; height: 1rem; accent-color: hsl(220 90% 20%); cursor: pointer; }
    .remember label { font-size: .875rem; color: #4b5563; cursor: pointer; }

    .submit {
      display: flex; width: 100%; align-items: center; justify-content: center; gap: .5rem; padding: .625rem 0;
      border: 0; border-radius: .75rem; color: #fff; font: inherit; font-size: .875rem; font-weight: 600; cursor: pointer; transition: opacity .15s;
    }
    .submit:hover:not(:disabled) { opacity: .9; }
    .submit:disabled { opacity: .6; cursor: wait; }
    .back-link { text-align: center; font-size: .75rem; }
    .back-link button { border: 0; background: none; color: #2563eb; cursor: pointer; font: inherit; }
    .back-link button:hover { text-decoration: underline; }

    .copy { margin-top: 1.5rem; text-align: center; font-size: .75rem; color: #000; }
  `,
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