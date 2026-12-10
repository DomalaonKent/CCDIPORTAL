import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../../core/config';

export type RegStatus = 'pending' | 'approved' | 'rejected' | 'needs_revision';
export type RegFilter = RegStatus | 'all';
export type DocKind = 'valid_id' | 'proof_of_enrollment' | 'photo' | 'white_form';
export interface VerifyChecks { identity_verified: boolean; photo_matches: boolean; white_form_verified: boolean; documents_complete: boolean }

export interface RegItem {
  id: number;
  tracking_token: string;
  full_name: string;
  email: string;
  contact_number: string;
  course: string;
  year_level: string;
  student_type: string;
  status: RegStatus;
  status_label: string;
  submitted_at: string;
  reviewer_name: string | null;
}

export interface RegList {
  data: RegItem[];
  total: number;
  page: number;
  per_page: number;
  counts: Record<RegFilter, number>;
}

export interface RegDetail {
  id: number;
  tracking_token: string;
  last_name: string;
  first_name: string;
  middle_name: string | null;
  suffix: string | null;
  gender: string | null;
  birthdate: string;
  civil_status: string | null;
  contact_number: string;
  email: string;
  address_house: string | null;
  address_street: string | null;
  address_barangay: string;
  address_city: string;
  address_province: string;
  address_zip: string | null;
  existing_student_id: string | null;
  course: string;
  year_level: string;
  semester: string;
  school_year: string;
  student_type: string;
  guardian_name: string | null;
  guardian_contact: string | null;
  emergency_contact: string | null;
  has_valid_id: boolean;
  has_proof_of_enrollment: boolean;
  has_photo: boolean;
  has_white_form: boolean;
  verification: { checks: VerifyChecks; remarks: string | null; verified_by: string; verified_at: string } | null;
  status: RegStatus;
  status_label: string;
  submitted_at: string;
  reviewed_at: string | null;
  reviewer_name: string | null;
  rejection_reason: string | null;
  revision_notes: string | null;
}

@Injectable({ providedIn: 'root' })
export class ApprovalService {
  private http = inject(HttpClient);
  private base = `${API_URL}/registrations`;

  list(opts: { status: RegFilter; search?: string; page?: number; perPage?: number }): Observable<RegList> {
    let params = new HttpParams().set('status', opts.status).set('page', opts.page ?? 1).set('per_page', opts.perPage ?? 15);
    if (opts.search?.trim()) params = params.set('search', opts.search.trim());
    return this.http.get<RegList>(this.base, { params });
  }

  get(id: number): Observable<RegDetail> {
    return this.http.get<RegDetail>(`${this.base}/${id}`);
  }

  approve(id: number, checks: VerifyChecks, remarks: string): Observable<{ ok: boolean; student_number: string; email: string }> {
    return this.http.post<{ ok: boolean; student_number: string; email: string }>(`${this.base}/${id}/approve`, { checks, remarks });
  }

  reject(id: number, reason: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${this.base}/${id}/reject`, { reason });
  }

  requestRevision(id: number, notes: string): Observable<{ ok: boolean }> {
    return this.http.post<{ ok: boolean }>(`${this.base}/${id}/request-revision`, { notes });
  }

  /** Blob ang kinukuha (may Authorization header) para mabuksan ang private na file. */
  document(id: number, kind: DocKind): Observable<Blob> {
    return this.http.get(`${this.base}/${id}/document/${kind}`, { responseType: 'blob' });
  }
}