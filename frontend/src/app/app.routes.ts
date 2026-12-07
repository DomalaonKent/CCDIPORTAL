import { Routes } from '@angular/router';
import { authGuard, guestGuard, loggedInGuard, roleGuard } from './core/guards';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login').then((m) => m.Login),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/register').then((m) => m.Register),
  },
  {
    path: 'registration/status/:token',
    loadComponent: () => import('./pages/registration-status').then((m) => m.RegistrationStatusPage),
  },
  {
    path: 'forgot-password',
    canActivate: [guestGuard],
    loadComponent: () => import('./core/forgot-password').then((m) => m.ForgotPassword),
  },
  {
    path: 'reset-password',
    canActivate: [guestGuard],
    loadComponent: () => import('./core/reset-password').then((m) => m.ResetPassword),
  },
  {
    path: 'registrations',
    canActivate: [authGuard, roleGuard('administrator', 'accounting')],
    loadComponent: () => import('./pages/registration-approvals').then((m) => m.RegistrationApprovals),
  },
  {
    path: 'registrations/:id',
    canActivate: [authGuard, roleGuard('administrator', 'accounting')],
    loadComponent: () => import('./pages/registration-review').then((m) => m.RegistrationReview),
  },
  {
    path: 'change-password',
    canActivate: [loggedInGuard],
    loadComponent: () => import('./pages/change-password').then((m) => m.ChangePassword),
  },
  {
    path: 'student/account',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./pages/student-account').then((m) => m.StudentAccount),
  },
    {
    path: 'student/payment',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./pages/student-payments').then((m) => m.StudentPayment),
  },
  {
    path: 'student/transactions',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./pages/student-transactions').then((m) => m.StudentTransactions),
  },
    {
    path: 'accounting/payments',
    canActivate: [authGuard, roleGuard('accounting', 'administrator')],
    loadComponent: () => import('./pages/accounting-payment').then((m) => m.AccountingPayments),
  },
  {
    path: 'admin',
    canActivate: [authGuard, roleGuard('administrator')],
    loadComponent: () => import('./pages/admin-dashboard').then((m) => m.AdminDashboard),
  },
  {
    path: 'accounting',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./pages/accounting-dashboard').then((m) => m.AccountingDashboard),
  },
  {
    path: 'student',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./pages/student-dashboard').then((m) => m.StudentDashboard),
  },
  { path: '**', redirectTo: 'login' },
];