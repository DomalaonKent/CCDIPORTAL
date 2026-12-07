import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { API_URL } from './config';

export type Role = 'administrator' | 'accounting' | 'student';
/** Role na pinipili sa login page (kapareho ng lumang system). */
export type LoginRole = 'admin' | 'accounting' | 'student';

export interface User {
  id: number;
  email: string;
  role: Role;
  name: string;
  must_change_password: boolean;
}

interface LoginResponse {
  access_token: string;
  token_type: string;
  user: User;
}

const TOKEN_KEY = 'ccdi_token';
const USER_KEY = 'ccdi_user';

function readFrom(store: () => Storage, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
}
function writeTo(store: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch {
    /* ignore */
  }
}
const local = () => localStorage;
const session = () => sessionStorage;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  // "Remember me" = localStorage (tumatagal), kung hindi = sessionStorage (nabubura pag isinara ang browser)
  private remembered = readFrom(local, TOKEN_KEY) !== null;
  private tokenSig = signal<string | null>(readFrom(local, TOKEN_KEY) ?? readFrom(session, TOKEN_KEY));
  private userSig = signal<User | null>(this.loadUser());

  readonly user = this.userSig.asReadonly();
  readonly isLoggedIn = computed(() => !!this.tokenSig() && !!this.userSig());

  get token(): string | null {
    return this.tokenSig();
  }

  private store(): () => Storage {
    return this.remembered ? local : session;
  }

  private loadUser(): User | null {
    const raw = readFrom(local, USER_KEY) ?? readFrom(session, USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  }

  private setUser(user: User): void {
    this.userSig.set(user);
    writeTo(this.store(), USER_KEY, JSON.stringify(user));
  }

  private clearStorage(): void {
    for (const s of [local, session]) {
      writeTo(s, TOKEN_KEY, null);
      writeTo(s, USER_KEY, null);
    }
  }

  login(email: string, password: string, role: LoginRole, remember: boolean): Observable<LoginResponse> {
    // FastAPI OAuth2 form: field name ay "username" (email ang laman)
    const body = new HttpParams()
      .set('username', email)
      .set('password', password)
      .set('role', role)
      .set('remember', String(remember));
    return this.http.post<LoginResponse>(`${API_URL}/auth/login`, body).pipe(
      tap((res) => {
        this.clearStorage();
        this.remembered = remember;
        this.tokenSig.set(res.access_token);
        writeTo(this.store(), TOKEN_KEY, res.access_token);
        this.setUser(res.user);
      }),
    );
  }

  changePassword(currentPassword: string, newPassword: string): Observable<{ ok: boolean }> {
    return this.http
      .post<{ ok: boolean }>(`${API_URL}/auth/change-password`, {
        current_password: currentPassword,
        new_password: newPassword,
      })
      .pipe(
        tap(() => {
          const u = this.userSig();
          if (u) this.setUser({ ...u, must_change_password: false });
        }),
      );
  }

  logout(): void {
    this.tokenSig.set(null);
    this.userSig.set(null);
    this.clearStorage();
    this.router.navigateByUrl('/login');
  }

  homeFor(role: Role): string {
    switch (role) {
      case 'administrator':
        return '/admin';
      case 'accounting':
        return '/accounting';
      default:
        return '/student';
    }
  }
}
