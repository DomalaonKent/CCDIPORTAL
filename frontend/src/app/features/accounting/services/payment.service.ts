import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../../../core/config';
import { AccountingPaymentPage } from '../../../shared/models/payment.model';

@Injectable({ providedIn: 'root' })
export class PaymentService {
  private http = inject(HttpClient);
  private a = `${API_URL}/accounting/payments`;

  payments(f: { status: string; q?: string; page?: number }): Observable<AccountingPaymentPage> {
    let p = new HttpParams().set('status', f.status).set('page', String(f.page ?? 1));
    if (f.q) p = p.set('q', f.q);
    return this.http.get<AccountingPaymentPage>(this.a, { params: p });
  }
  approve(id: number): Observable<unknown> { return this.http.post(`${this.a}/${id}/approve`, {}); }
  reject(id: number, reason: string): Observable<unknown> { return this.http.post(`${this.a}/${id}/reject`, { reason }); }
  paymentProof(id: number): Observable<Blob> { return this.http.get(`${this.a}/${id}/proof`, { responseType: 'blob' }); }
}
