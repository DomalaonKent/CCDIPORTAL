import { StudentForm } from '../manage/student-form.component';
import { PdfButton } from '../../../shared/components/pdf-button.component';
import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate, peso } from '../../../core/format';
import { TERM_STATUS, TX_STATUS } from '../../../shared/models/payment.model';

/** Isang page: listahan ng students -> i-click -> ledger, assessment (Accounting Staff), bayad (Cashier). */
@Component({
  selector: 'app-accounting-students',
  imports: [AppShell, RouterLink, PdfButton, StudentForm],
  templateUrl: './students.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss'],
})
export class AccountingStudents {
  private http = inject(HttpClient);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private base = `${API_URL}/accounting`;
  readonly peso = peso;
  readonly encode = encodeURIComponent;
  readonly date = formatDate;
  readonly termStatus = TERM_STATUS;
  readonly txStatus = TX_STATUS;

  me = signal<any>(null);
  list = signal<any>(null);
  one = signal<any>(null);
  preview = signal<any>(null);
  msg = signal('');
  ok = signal(true);
  busy = signal(false);
  q = '';
  balanceOnly = false;
  private sid = 0;

  constructor() {
    this.http.get(`${this.base}/me`).subscribe((r) => this.me.set(r));
    this.route.paramMap.subscribe((p) => {
      this.sid = Number(p.get('id') ?? 0);
      this.one.set(null); this.preview.set(null); this.msg.set('');
      this.balanceOnly = this.route.snapshot.queryParamMap.get('filter') === 'balance';
      this.sid ? this.loadOne() : this.load();
    });
    this.route.queryParamMap.subscribe((p) => {
      this.balanceOnly = p.get('filter') === 'balance';
      if (!this.sid) this.load();
    });
  }

  private fail = (e: any) => { this.busy.set(false); this.ok.set(false); this.msg.set(parseApiErrors(e).general || 'Paki-check ang mga nilagay.'); };

  load(page = 1): void {
    this.http.get(`${this.base}/students`, { params: { q: this.q, balance_only: this.balanceOnly, page } })
      .subscribe({ next: (r) => this.list.set(r), error: this.fail });
  }
  loadOne(): void {
    this.http.get(`${this.base}/students/${this.sid}`).subscribe({ next: (r) => this.one.set(r), error: this.fail });
  }
  search(v: string): void { this.q = v; this.load(); }
  filter(balance: boolean): void {
    this.router.navigate(['/accounting/students'], { queryParams: balance ? { filter: 'balance' } : {} });
  }
  open(id: number): void { this.router.navigate(['/accounting/students', id]); }

  download(): void {
    this.http.get(`${this.base}/students.csv`, { params: { q: this.q, balance_only: this.balanceOnly }, responseType: 'blob' })
      .subscribe({ next: (b) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b); a.download = 'students.csv'; a.click();
        URL.revokeObjectURL(a.href);
      }, error: this.fail });
  }

  assess(save: boolean, sy: string, sem: string, year: string, lec: string, lab: string, nstp: string, disc: string, name: string): void {
    if (save && !confirm('I-save ang assessment na ito sa ledger ng student?')) return;
    this.busy.set(true); this.msg.set('');
    const body = { school_year: sy, semester: +sem, year_level: +year, lec_units: +lec, lab_subjects: +lab,
      nstp_units: +nstp, discount_percent: +disc, discount_name: name, save };
    this.http.post(`${this.base}/students/${this.sid}/assessment`, body).subscribe({
      next: (r) => {
        this.busy.set(false);
        if (!save) { this.preview.set(r); return; }
        this.preview.set(null); this.ok.set(true); this.msg.set('Na-save ang assessment.'); this.loadOne();
      },
      error: this.fail,
    });
  }

  pay(amount: string, orNumber: string, method: string): void {
    if (!confirm(`Tanggapin ang ${peso(+amount)} (OR ${orNumber})?`)) return;
    this.busy.set(true); this.msg.set('');
    this.http.post(`${this.base}/students/${this.sid}/payments`, { amount: +amount, or_number: orNumber, method }).subscribe({
      next: () => { this.busy.set(false); this.ok.set(true); this.msg.set('Na-record ang bayad.'); this.loadOne(); },
      error: this.fail,
    });
  }
}