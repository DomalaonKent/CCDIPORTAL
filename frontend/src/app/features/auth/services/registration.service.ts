import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../../core/config';

export interface RegistrationOptions {
  courses: string[];
  currentYear: number;
  schoolYears: string[];
}

export interface RegistrationStatus {
  id: number;
  tracking_token: string;
  full_name: string;
  email: string;
  course: string;
  year_level: string;
  student_type: string;
  submitted_at: string;
  reviewed_at: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'needs_revision';
  status_label: string;
  rejection_reason: string | null;
  revision_notes: string | null;
}

@Injectable({ providedIn: 'root' })
export class RegistrationService {
  private http = inject(HttpClient);

  options(): Observable<RegistrationOptions> {
    return this.http.get<RegistrationOptions>(`${API_URL}/auth/registration-options`);
  }

  submit(data: FormData): Observable<{ tracking_token: string }> {
    return this.http.post<{ tracking_token: string }>(`${API_URL}/auth/register`, data);
  }

  status(token: string): Observable<RegistrationStatus> {
    return this.http.get<RegistrationStatus>(`${API_URL}/auth/registration-status/${encodeURIComponent(token)}`);
  }
}
