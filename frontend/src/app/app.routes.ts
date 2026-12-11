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
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/registration-approvals/registration-approvals.component').then((m) => m.RegistrationApprovals),
  },
  {
    path: 'registrations/:id',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/registration-review/registration-review.component').then((m) => m.RegistrationReview),
  },
  {
    path: 'settings',
    canActivate: [authGuard],
    loadComponent: () => import('./features/settings/settings.component').then((m) => m.Settings),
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
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/payments/payments.component').then((m) => m.AccountingPayments),
  },
  {
    path: 'accounting/students',
    canActivate: [authGuard, roleGuard('accounting', 'administrator')],
    loadComponent: () => import('./features/accounting/students/students.component').then((m) => m.AccountingStudents),
  },
  {
    path: 'accounting/students/:id',
    canActivate: [authGuard, roleGuard('accounting', 'administrator')],
    loadComponent: () => import('./features/accounting/students/students.component').then((m) => m.AccountingStudents),
  },
  {
    path: 'accounting/reports',
    canActivate: [authGuard, roleGuard('accounting', 'administrator')],
    loadComponent: () => import('./features/accounting/reports/reports.component').then((m) => m.FinancialReports),
  },
    {
    path: 'accounting/assessments',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/assessments/assessments.component').then((m) => m.Assessments),
  },
  {
    path: 'accounting/assessments/new',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/assessments/new-assessment.component').then((m) => m.NewAssessment),
  },
  {
    path: 'accounting/subjects',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/subjects/subjects.component').then((m) => m.Subjects),
  },
  {
    path: 'accounting/curriculum-presets',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/curriculum-presets/curriculum-presets.component').then((m) => m.CurriculumPresets),
  },
  {
    path: 'accounting/scholarships',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/scholarships/scholarships.component').then((m) => m.Scholarships),
  },
  {
    path: 'accounting/fees',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/fee-settings/fee-settings.component').then((m) => m.FeeSettings),
  },
  {
    path: 'accounting/notifications',
    canActivate: [authGuard, roleGuard('accounting')],
    loadComponent: () => import('./features/accounting/notifications/notifications.component').then((m) => m.AccountingNotifications),
  },
  {
    path: 'student/notifications',
    canActivate: [authGuard, roleGuard('student')],
    loadComponent: () => import('./features/student/notifications/notifications.component').then((m) => m.StudentNotifications),
  },
  {
    path: 'accounting/transactions',
    data: { view: 'tx' },
    canActivate: [authGuard, roleGuard('accounting', 'administrator')],
    loadComponent: () => import('./features/accounting/manage/manage.component').then((m) => m.Manage),
  },
  {
    path: 'accounting/due-dates',
    data: { view: 'due' },
    canActivate: [authGuard, roleGuard('accounting', 'administrator')],
    loadComponent: () => import('./features/accounting/manage/manage.component').then((m) => m.Manage),
  },
  {
    path: 'admin/users',
    canActivate: [authGuard, roleGuard('administrator')],
    loadComponent: () => import('./features/admin/users/users.component').then((m) => m.AdminUsers),
  },
  {
    path: 'accounting/archive',
    canActivate: [authGuard, roleGuard('accounting', 'administrator')],
    loadComponent: () => import('./features/accounting/archive/archive.component').then((m) => m.StudentArchive),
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