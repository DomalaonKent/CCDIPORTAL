import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../../core/config';

@Injectable({ providedIn: 'root' })
export class PasswordResetService {
  private http = inject(HttpClient);

  forgot(email: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${API_URL}/auth/forgot-password`, { email });
  }

  reset(data: { email: string; token: string; password: string; password_confirmation: string }): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${API_URL}/auth/reset-password`, data);
  }
}