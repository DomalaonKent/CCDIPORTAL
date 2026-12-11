import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './config';

export interface AdminDashboardData {
  staff_total: number;
  staff_active: number;
  staff_inactive: number;
  total_students: number;
  active_students: number;
  archived_students: number;
  total_payments: number;
  outstanding: number;
  staff: { id: number; name: string; email: string; position: string; is_active: boolean; last_login_at: string | null }[];
}

export interface AccountingDashboardData {
  stats: {
    total_students: number;
    active_students: number;
    total_charges: number;
    total_payments: number;
    total_pending: number;
    collection_rate: number;
    pending_registrations: number;
  };
  studentsWithBalance: { id: number; name: string; email: string; account_id: string; course: string; year_level: string; balance: number }[];
  recentPayments: { id: number; reference: string; student_name: string; amount: number; status: string; paid_at: string | null; created_at: string }[];
  paymentTrends: { month: string; total: number; count: number }[];
  currentTerm: { year: string; semester: string };
  attention?: { payments_to_approve: number; overdue_students: number };
  studentFeeStats: {
    total_assessments: number;
    total_assessment_amount: number;
    pending_assessments_count: number;
    recent_assessments: number;
    recent_payments_amount: number;
  };
}

export interface StudentDashboardData {
  account: { balance: number };
  latestAssessment: { id: number; assessment_number: string; total_assessment: number; status: string; created_at: string } | null;
  paymentTerms: {
    id: number; term_name: string; term_order: number; percentage: number; amount: number; balance: number;
    due_date: string | null; status: string; remarks: string | null; paid_date: string | null;
  }[];
  recentTransactions: {
    id: number; reference: string; or_number: string | null; payment_channel: string | null; type: string;
    amount: number; status: string; created_at: string;
  }[];
  stats: { total_fees: number; total_paid: number; remaining_balance: number; pending_charges_count: number };
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private http = inject(HttpClient);
  admin(): Observable<AdminDashboardData> { return this.http.get<AdminDashboardData>(`${API_URL}/admin/dashboard`); }
  accounting(): Observable<AccountingDashboardData> { return this.http.get<AccountingDashboardData>(`${API_URL}/accounting/dashboard`); }
  student(): Observable<StudentDashboardData> { return this.http.get<StudentDashboardData>(`${API_URL}/student/dashboard`); }
}