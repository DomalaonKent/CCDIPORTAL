import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../../core/config';
import { TxStatus, TxDetail, AccountData, PaymentMethod, TxPage } from '../../../shared/models/payment.model';

@Injectable({ providedIn: 'root' })
export class StudentService {
  private http = inject(HttpClient);
  private s = `${API_URL}/student`;

  account(): Observable<AccountData> { return this.http.get<AccountData>(`${this.s}/account`); }
  methods(): Observable<{ methods: PaymentMethod[] }> { return this.http.get<{ methods: PaymentMethod[] }>(`${this.s}/payment-methods`); }
  transactions(f: { page?: number; page_size?: number; kind?: string; status?: string; q?: string }): Observable<TxPage> {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== '' && v !== null) p = p.set(k, String(v));
    return this.http.get<TxPage>(`${this.s}/transactions`, { params: p });
  }
  transaction(id: number): Observable<TxDetail> { return this.http.get<TxDetail>(`${this.s}/transactions/${id}`); }
  submit(body: FormData): Observable<{ id: number; status: TxStatus }> { return this.http.post<{ id: number; status: TxStatus }>(`${this.s}/payments`, body); }
  uploadProof(id: number, file: File, reference?: string): Observable<unknown> {
    const fd = new FormData(); fd.append('proof', file);
    if (reference) fd.append('reference_number', reference);
    return this.http.post(`${this.s}/payments/${id}/proof`, fd);
  }
  checkout(amount: number, selected_term_id: number): Observable<{ checkout_url: string }> {
    return this.http.post<{ checkout_url: string }>(`${this.s}/checkout`, { amount, selected_term_id });
  }
  finishCheckout(id: number, action: 'verify' | 'cancel'): Observable<{ status: string }> {
    return this.http.post<{ status: string }>(`${this.s}/checkout/${id}/${action}`, {});
  }
  cancel(id: number): Observable<unknown> { return this.http.delete(`${this.s}/payments/${id}`); }
  proof(id: number): Observable<Blob> { return this.http.get(`${this.s}/payments/${id}/proof`, { responseType: 'blob' }); }
}