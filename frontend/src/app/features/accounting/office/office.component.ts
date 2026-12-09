import { PdfButton } from '../../../shared/components/pdf-button.component';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { AuthService } from '../../../core/auth.service';
import { formatDate, peso } from '../../../core/format';

/** Reports, Fee Settings, at Notifications. Ang route data na "view" ang pumipili. */
@Component({
  selector: 'app-office',
  imports: [AppShell, PdfButton],
  templateUrl: './office.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss'],
})
export class Office {
  private http = inject(HttpClient);
  readonly peso = peso;
  readonly date = formatDate;
  readonly view: 'reports' | 'fees' | 'notices' = inject(ActivatedRoute).snapshot.data['view'];
  readonly isStudent = inject(AuthService).user()?.role === 'student';
  readonly title = { reports: 'Financial Reports', fees: 'Fee Settings', notices: 'Notifications' }[this.view];

  data = signal<any>(null);
  canEdit = signal(false);
  msg = signal('');
  ok = signal(true);
  start = new Date().toLocaleDateString('en-CA').slice(0, 8) + '01';
  end = new Date().toLocaleDateString('en-CA');

  constructor() {
    if (this.view === 'fees') this.http.get<any>(`${API_URL}/accounting/me`).subscribe((r) => this.canEdit.set(r.can_assess));
    this.load();
  }

  private fail = (e: any) => { this.ok.set(false); this.msg.set(parseApiErrors(e).general || 'Paki-check ang mga nilagay.'); };

  load(): void {
    const url = { reports: `accounting/reports?start=${this.start}&end=${this.end}`, fees: 'accounting/fees', notices: 'notifications' }[this.view];
    this.http.get(`${API_URL}/${url}`).subscribe({ next: (r) => this.data.set(r), error: this.fail });
  }

  range(start: string, end: string): void { this.start = start; this.end = end; this.msg.set(''); this.load(); }

  download(): void {
    this.http.get(`${API_URL}/accounting/reports.csv?start=${this.start}&end=${this.end}`, { responseType: 'blob' }).subscribe({
      next: (b) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b); a.download = `collections_${this.start}_${this.end}.csv`; a.click();
        URL.revokeObjectURL(a.href);
      },
      error: this.fail,
    });
  }

  send(method: 'POST' | 'PUT' | 'DELETE', path: string, body: unknown, done: string): void {
    this.msg.set('');
    this.http.request(method, `${API_URL}/${path}`, { body }).subscribe({
      next: () => { this.ok.set(true); this.msg.set(done); this.load(); },
      error: this.fail,
    });
  }

  saveFees(): void {
    if (!confirm('I-save ang bagong rates? Sa mga bagong assessment lang ito gagamitin.')) return;
    this.send('PUT', 'accounting/fees', this.data().map((f: any) => ({ id: f.id, amount: f.amount })), 'Na-save ang fees.');
  }

  remove(path: string): void {
    if (confirm('Sigurado ka bang tatanggalin ito?')) this.send('DELETE', path, null, 'Natanggal na.');
  }
}