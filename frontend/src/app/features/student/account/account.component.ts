import { PdfButton } from '../../../shared/components/pdf-button.component';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { daysUntil, formatDate, peso } from '../../../core/format';
import { AccountData, AccountSubject, CHANNEL, TERM_STATUS, TX_STATUS, TxPage } from '../../../shared/models/payment.model';
import { StudentService } from '../services/student.service';

type Tab = 'fees' | 'subjects' | 'history';

/** View Account — katumbas ng Student/AccountOverview.vue ng lumang system. */
@Component({
  selector: 'app-student-account',
  imports: [AppShell, Icon, RouterLink, PdfButton],
  templateUrl: './account.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss'],
})
export class StudentAccount {
  /** Kabuuan ng isang column sa subjects table. */
  units = (rows: AccountSubject[], key: 'lec_units' | 'lab_units' | 'total_units' | 'amount') => Math.round(rows.reduce((a, r) => a + (r[key] ?? 0), 0) * 100) / 100;

  private api = inject(StudentService);
  readonly peso = peso;
  readonly date = formatDate;

  d = signal<AccountData | null>(null);
  history = signal<TxPage | null>(null);
  error = signal('');
  tab = signal<Tab>('fees');

  awaitingProof = computed(() => (this.d()?.pendingPayments ?? []).filter((p) => p.status === 'awaiting_proof'));
  awaitingApproval = computed(() => (this.d()?.pendingPayments ?? []).filter((p) => p.status === 'awaiting_approval'));
  firstUnpaid = computed(() => (this.d()?.paymentTerms ?? []).filter((t) => t.balance > 0).sort((a, b) => a.term_order - b.term_order)[0]?.id ?? null);

  /** fee_breakdown galing sa JSONB — pwedeng iba-iba ang hugis, kaya maingat ang pagbasa. */
  breakdown = computed(() =>
    (this.d()?.assessment?.fee_breakdown ?? [])
      .map((f) => ({ label: String(f['name'] ?? f['label'] ?? f['description'] ?? ''), amount: Number(f['amount'] ?? 0) }))
      .filter((f) => f.label),
  );

  hasPending = (termId: number) => (this.d()?.pendingPayments ?? []).some((p) => p.selected_term_id === termId);
  overdue = (due: string | null) => { const n = daysUntil(due); return n !== null && n < 0; };
  termStatus = (s: string) => TERM_STATUS[s] ?? { label: s, cls: 'b-gray' };
  txStatus = (s: string) => TX_STATUS[s] ?? { label: s, cls: 'b-gray' };
  channel = (c: string | null) => (c ? CHANNEL[c] ?? c : '—');

  constructor() {
    this.load();
    // Auto-refresh habang may payment na naghihintay ng verification (kapareho ng lumang system)
    const timer = setInterval(() => { if (this.awaitingApproval().length) this.load(); }, 15000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private load(): void {
    this.api.account().subscribe({
      next: (r) => this.d.set(r),
      error: () => this.error.set('Could not load your account. Is the backend running?'),
    });
    this.api.transactions({ page_size: 8 }).subscribe({ next: (r) => this.history.set(r), error: () => undefined });
  }
}