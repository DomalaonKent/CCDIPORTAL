import { Routes } from '@angular/router';
import { authGuard, guestGuard, loggedInGuard, roleGuard } from './core/guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login/login.component').then((m) => m.Login),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/register/register.component').then((m) => m.Register),
  },
  {
    path: 'registration/status/:token',
    loadComponent: () => import('./features/auth/registration-status/registration-status.component').then((m) => m.RegistrationStatusPage),
  },
  {
    path: 'forgot-password',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/forgot-password/forgot-password.component').then((m) => m.ForgotPassword),
  },
  {
    path: 'reset-password',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/reset-password/reset-password.component').then((m) => m.ResetPassword),
  },
  {
    path: 'registrations',
    canActivate: [authGuard, roleGuard('administrator', 'accounting')],
    loadComponent: () => import('./features/accounting/registration-approvals/registration-approvals.component').then((m) => m.RegistrationApprovals),
  },
  {
    path: 'registrations/:id',
    canActivate: [authGuard, roleGuard('administrator', 'accounting')],
    loadComponent: () => import('./features/accounting/registration-review/registration-review.component').then((m) => m.RegistrationReview),
  },
  {
    path: 'change-password',
    canActivate: [loggedInGuard],
    loadComponent: () => import('./features/auth/change-password/change-password.component').then((m) => m.ChangePassword),
  },
  {
    path: 'student/account',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./features/student/account/account.component').then((m) => m.StudentAccount),
  },
    {
    path: 'student/payment',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./features/student/payment/payment.component').then((m) => m.StudentPayment),
  },
  {
    path: 'student/transactions',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./features/student/transactions/transactions.component').then((m) => m.StudentTransactions),
  },
    {
    path: 'accounting/payments',
    canActivate: [authGuard, roleGuard('accounting', 'administrator')],
    loadComponent: () => import('./features/accounting/payments/payments.component').then((m) => m.AccountingPayments),
  },
  {
    path: 'admin',
    canActivate: [authGuard, roleGuard('administrator')],
    loadComponent: () => import('./features/admin/dashboard/dashboard.component').then((m) => m.AdminDashboard),
  },
  {
    path: 'accounting',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/dashboard/dashboard.component').then((m) => m.AccountingDashboard),
  },
  {
    path: 'student',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./features/student/dashboard/dashboard.component').then((m) => m.StudentDashboard),
  },
  { path: '**', redirectTo: 'login' },
];