import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate, peso } from '../../../core/format';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';

/** Transactions (lahat) at Due Dates. */
@Component({
  selector: 'app-manage',
  imports: [AppShell],
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss'],
  template: `
    <app-shell><div class="wrap">
      <div class="hero"><h1>{{ isDue ? 'Due Dates (current semester)' : 'Transactions' }}</h1></div>
      @if (msg()) { <div class="alert blue"><div>{{ msg() }}</div></div> }
      @if (isDue) {
        @for (t of data(); track t.term_name) {
          <div class="card filters">
            <b>{{ t.term_name }}</b>
            <input #d class="ui-input" type="date" [value]="t.due_date || ''" />
            <button class="btn primary" (click)="setDue(t.term_name, d.value)">I-save</button>
          </div>
        }
      } @else {
        <div class="card filters">
          <input #a class="ui-input" type="date" [value]="start" />
          <input #b class="ui-input" type="date" [value]="end" />
          <select #k class="ui-select"><option value="">Lahat</option><option value="payment">Bayad</option><option value="charge">Charge</option></select>
          <input #q class="ui-input" placeholder="Apelyido, student no. o OR" />
          <button class="btn primary" (click)="search(a.value, b.value, k.value, q.value)">Hanapin</button>
        </div>
        @if (data(); as p) {
          <div class="tbl-wrap"><table class="tbl">
            <thead><tr><th>Date</th><th>Student</th><th>Uri</th><th>OR / Reference</th><th class="r">Amount</th><th>Status</th></tr></thead>
            <tbody>
              @for (t of p.items; track t.id) {
                <tr><td>{{ date(t.created_at) }}</td><td>{{ t.name }}</td><td>{{ t.kind }}</td><td class="mono">{{ t.ref }}</td><td class="r">{{ peso(t.amount) }}</td><td>{{ t.status }}</td></tr>
              } @empty { <tr><td colspan="6">Walang nahanap.</td></tr> }
            </tbody>
          </table></div>
          <div class="pager"><span>{{ p.total }} record(s), page {{ p.page }} of {{ p.pages }}</span><div>
            <button class="btn sm2" [disabled]="p.page <= 1" (click)="load(p.page - 1)">Prev</button>
            <button class="btn sm2" [disabled]="p.page >= p.pages" (click)="load(p.page + 1)">Next</button>
          </div></div>
        }
      }
    </div></app-shell>
  `,
})
export class Manage {
  private http = inject(HttpClient);
  readonly peso = peso;
  readonly date = formatDate;
  readonly isDue = inject(ActivatedRoute).snapshot.data['view'] === 'due';
  data = signal<any>(null);
  msg = signal('');
  end = new Date().toLocaleDateString('en-CA');
  start = this.end.slice(0, 8) + '01';
  private kind = '';
  private q = '';

  constructor() { this.load(); }
  private fail = (e: any) => this.msg.set(parseApiErrors(e).general || 'Paki-check ang mga nilagay.');

  load(page = 1): void {
    const req = this.isDue
      ? this.http.get(`${API_URL}/accounting/due-dates`)
      : this.http.get(`${API_URL}/accounting/transactions`, { params: { start: this.start, end: this.end, kind: this.kind, q: this.q, page } });
    req.subscribe({ next: (r) => this.data.set(r), error: this.fail });
  }
  search(start: string, end: string, kind: string, q: string): void {
    Object.assign(this, { start, end, kind, q });
    this.load();
  }
  setDue(term_name: string, due_date: string): void {
    this.http.put(`${API_URL}/accounting/due-dates`, { term_name, due_date }).subscribe({
      next: () => { this.msg.set(`Na-save ang due date ng ${term_name}.`); this.load(); },
      error: this.fail,
    });
  }
}