import { PdfButton } from '../../../shared/components/pdf-button.component';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { formatDate, peso } from '../../../core/format';
import { CHANNEL, TX_STATUS, TxDetail, TxPage, openBlobInTab } from '../../../shared/models/payment.model';
import { StudentService } from '../services/student.service';

const KIND: Record<string, string> = { payment: 'Payment', charge: 'Charge', refund: 'Refund', adjustment: 'Adjustment' };

/** Transaction History — katumbas ng Transactions/Index.vue + Show.vue ng lumang system. */
@Component({
  selector: 'app-student-transactions',
  imports: [AppShell, Icon, RouterLink, PdfButton],
  templateUrl: './transactions.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss', './transactions.component.scss'],
})
export class StudentTransactions {
  private api = inject(StudentService);
  readonly peso = peso;
  readonly date = formatDate;
  readonly kinds = Object.entries(KIND);
  readonly statuses = Object.entries(TX_STATUS).map(([k, s]) => [k, s.label] as const);

  data = signal<TxPage | null>(null);
  error = signal('');
  q = signal('');
  kindF = signal('');
  statusF = signal('');
  page = signal(1);
  sel = signal<TxDetail | null>(null);
  busy = signal(false);
  actionError = signal('');
  filtered = computed(() => !!(this.q() || this.kindF() || this.statusF()));
  private timer: ReturnType<typeof setTimeout> | undefined;

  v = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value;
  kind = (k: string) => KIND[k] ?? k;
  channel = (c: string | null) => (c ? CHANNEL[c] ?? c : '—');
  status = (s: string) => TX_STATUS[s] ?? { label: s, cls: 'b-gray' };

  constructor() { this.load(); }

  load(): void {
    this.api.transactions({ page: this.page(), page_size: 15, kind: this.kindF(), status: this.statusF(), q: this.q().trim() }).subscribe({
      next: (r) => { this.data.set(r); this.error.set(''); },
      error: () => this.error.set('Could not load your transactions. Is the backend running?'),
    });
  }
  onSearch(v: string): void { this.q.set(v); clearTimeout(this.timer); this.timer = setTimeout(() => { this.page.set(1); this.load(); }, 350); }
  setKind(v: string): void { this.kindF.set(v); this.page.set(1); this.load(); }
  setStatus(v: string): void { this.statusF.set(v); this.page.set(1); this.load(); }
  go(p: number): void { this.page.set(p); this.load(); }

  open(id: number): void {
    this.actionError.set('');
    this.api.transaction(id).subscribe({ next: (t) => this.sel.set(t), error: () => this.error.set('Could not open this transaction.') });
  }
  close(): void { this.sel.set(null); }
  print(): void { window.print(); }

  viewProof(id: number): void { openBlobInTab(this.api.proof(id), () => this.actionError.set('Could not open the proof of payment.')); }

  upload(id: number, e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { this.actionError.set('The file may not be greater than 5MB.'); return; }
    this.busy.set(true); this.actionError.set('');
    this.api.uploadProof(id, f).subscribe({
      next: () => { this.busy.set(false); this.open(id); this.load(); },
      error: (err: HttpErrorResponse) => { this.busy.set(false); const x = parseApiErrors(err); this.actionError.set(Object.values(x.fields)[0] || x.general); },
    });
  }

  cancel(id: number): void {
    if (!confirm('Cancel this payment? You can submit a new one afterwards.')) return;
    this.busy.set(true); this.actionError.set('');
    this.api.cancel(id).subscribe({
      next: () => { this.busy.set(false); this.close(); this.load(); },
      error: (err: HttpErrorResponse) => { this.busy.set(false); this.actionError.set(parseApiErrors(err).general); },
    });
  }
}