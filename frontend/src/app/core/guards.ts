import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, Role } from './auth.service';

/** Para sa /login: kung naka-login na, ihatid sa dashboard niya. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = auth.user();
  if (!auth.isLoggedIn() || !user) return true;
  return router.parseUrl(user.must_change_password ? '/change-password' : auth.homeFor(user.role));
};

/** Kailangang naka-login lang (gamit sa /change-password). */
export const loggedInGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.isLoggedIn() ? true : router.parseUrl('/login');
};

/** Naka-login at tapos na magpalit ng temp password. */
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = auth.user();
  if (!auth.isLoggedIn() || !user) return router.parseUrl('/login');
  if (user.must_change_password) return router.parseUrl('/change-password');
  return true;
};

/** Usage: canActivate: [authGuard, roleGuard('administrator')] */
export const roleGuard = (...roles: Role[]): CanActivateFn => {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const user = auth.user();
    if (!user) return router.parseUrl('/login');
    return roles.includes(user.role) ? true : router.parseUrl(auth.homeFor(user.role));
  };
};
