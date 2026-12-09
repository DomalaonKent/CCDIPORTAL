import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_URL } from '../../../core/config';

export interface StudentRow { id: number; student_number: string; name: string; course: string | null; year_level: number | null; balance: number; assessed: boolean; pending: number }
export interface Me { position: string; assess: boolean; cash: boolean }
export interface Quote { total: number; discount: number; breakdown: { name: string; amount: number }[]; terms: { name: string; amount: number }[] }

@Injectable({ providedIn: 'root' })
export class StudentsService {
  private http = inject(HttpClient);
  private url = `${API_URL}/accounting`;
  me() { return this.http.get<Me>(`${this.url}/me`); }
  list() { return this.http.get<StudentRow[]>(`${this.url}/students`); }
  assess(id: number, body: object) { return this.http.post<Quote>(`${this.url}/students/${id}/assessment`, body); }
  cash(id: number, amount: number) { return this.http.post(`${this.url}/students/${id}/cash`, { amount }); }
}
