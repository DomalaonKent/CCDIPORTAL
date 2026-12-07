import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './config';

export type TxStatus = 'pending' | 'awaiting_proof' | 'awaiting_approval' | 'paid' | 'failed' | 'cancelled';

export interface Tx {
  id: number;
  reference: string;
  or_number: string | null;
  kind: string;
  category: string | null;
  description: string | null;
  amount: number;
  status: TxStatus;
  payment_channel: string | null;
  term_name: string | null;
  selected_term_id: number | null;
  bank_reference: string | null;
  has_proof: boolean;
  rejection_reason: string | null;
  created_at: string;
  paid_at: string | null;
}

export interface AllocationLine {
  term_id: number; term_name: string; applied: number; balance_before: number; balance_after: number;
  status_after: string; carried_forward: number; carried_to_term: string | null;
}

export interface TxDetail extends Tx {
  notes: string | null;
  declared_paid_date: string | null;
  allocation: AllocationLine[];
  approved_by: string | null;
  student: { name: string; student_number: string; course: string };
}

export interface PaymentTerm {
  id: number; term_name: string; term_order: number; percentage: number; amount: number; balance: number;
  due_date: string | null; status: string; remarks: string | null; paid_date: string | null;
}

export interface AccountData {
  student: { id: number; name: string; student_number: string; account_number: string; course: string; year_level: string };
  assessment: {
    id: number; assessment_number: string; status: string; school_year: string; semester: string; year_level: string;
    tuition_fee: number; other_fees: number; discount_name: string | null; discount_amount: number;
    total_assessment: number; fee_breakdown: Record<string, unknown>[]; created_at: string;
  } | null;
  paymentTerms: PaymentTerm[];
  subjects: { code: string; name: string; lec_units: number; lab_units: number; amount: number }[];
  pendingPayments: Tx[];
  stats: { total_assessment: number; total_paid: number; paid_count: number; remaining_balance: number; pending_amount: number };
}

export interface PaymentMethod { value: string; label: string; bank_name: string; account_name: string; account_number: string }

export interface TxPage {
  items: Tx[]; total: number; page: number; pages: number;
  summary: { total_paid: number; pending_amount: number; failed_count: number; count: number };
}

export interface AccountingPayment extends Tx { student_name: string; student_number: string; course: string | null }
export interface AccountingPaymentPage {
  items: AccountingPayment[]; total: number; page: number; pages: number; counts: Record<string, number>;
}

/** Label + kulay ng badge ng bawat status (kapareho ng ccdi-badge ng lumang system). */
export const TX_STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: 'Paid', cls: 'b-green' },
  pending: { label: 'Pending', cls: 'b-yellow' },
  awaiting_proof: { label: 'Proof Needed', cls: 'b-red' },
  awaiting_approval: { label: 'Awaiting Verification', cls: 'b-blue' },
  failed: { label: 'Rejected', cls: 'b-red' },
  cancelled: { label: 'Cancelled', cls: 'b-gray' },
};

export const TERM_STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: 'Paid', cls: 'b-green' },
  pending: { label: 'Pending', cls: 'b-yellow' },
  partial: { label: 'Partial', cls: 'b-blue' },
  overdue: { label: 'Overdue', cls: 'b-red' },
  underpaid: { label: 'Underpaid', cls: 'b-red' },
  processed: { label: 'Carried Forward', cls: 'b-blue' },
};

export const CHANNEL: Record<string, string> = { bank: 'Bank Transfer', gcash: 'GCash', cash: 'Cash', card: 'Card' };

/** Binubuksan ang file (resibo) sa bagong tab. Nauuna ang window.open para hindi ma-block ng popup blocker. */
export function openBlobInTab(source: Observable<Blob>, onError: () => void): void {
  const w = window.open('', '_blank');
  source.subscribe({
    next: (blob) => {
      const url = URL.createObjectURL(blob);
      if (w) w.location.href = url; else window.open(url, '_blank');
    },
    error: () => { w?.close(); onError(); },
  });
}

@Injectable({ providedIn: 'root' })
export class StudentService {
  private http = inject(HttpClient);
  private s = `${API_URL}/student`;
  private a = `${API_URL}/accounting/payments`;

  account(): Observable<AccountData> { return this.http.get<AccountData>(`${this.s}/account`); }
  methods(): Observable<{ methods: PaymentMethod[] }> { return this.http.get<{ methods: PaymentMethod[] }>(`${this.s}/payment-methods`); }
  transactions(f: { page?: number; page_size?: number; kind?: string; status?: string; q?: string }): Observable<TxPage> {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '' && v !== null) p = p.set(k, String(v));
    return this.http.get<TxPage>(`${this.s}/transactions`, { params: p });
  }
  transaction(id: number): Observable<TxDetail> { return this.http.get<TxDetail>(`${this.s}/transactions/${id}`); }
  submit(body: FormData): Observable<{ id: number; status: TxStatus }> { return this.http.post<{ id: number; status: TxStatus }>(`${this.s}/payments`, body); }
  uploadProof(id: number, file: File): Observable<unknown> {
    const fd = new FormData(); fd.append('proof', file);
    return this.http.post(`${this.s}/payments/${id}/proof`, fd);
  }
  cancel(id: number): Observable<unknown> { return this.http.delete(`${this.s}/payments/${id}`); }
  proof(id: number): Observable<Blob> { return this.http.get(`${this.s}/payments/${id}/proof`, { responseType: 'blob' }); }

  // --- Accounting (verification)
  payments(f: { status: string; q?: string; page?: number }): Observable<AccountingPaymentPage> {
    let p = new HttpParams().set('status', f.status).set('page', String(f.page ?? 1));
    if (f.q) p = p.set('q', f.q);
    return this.http.get<AccountingPaymentPage>(this.a, { params: p });
  }
  approve(id: number): Observable<unknown> { return this.http.post(`${this.a}/${id}/approve`, {}); }
  reject(id: number, reason: string): Observable<unknown> { return this.http.post(`${this.a}/${id}/reject`, { reason }); }
  paymentProof(id: number): Observable<Blob> { return this.http.get(`${this.a}/${id}/proof`, { responseType: 'blob' }); }
}