import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { formatDate, peso } from '../../../core/format';
import { AccountingPayment, AccountingPaymentPage, CHANNEL, TX_STATUS } from '../../../shared/models/payment.model';
import { PaymentService } from '../services/payment.service';

const TABS: [string, string][] = [
  ['awaiting_approval', 'Awaiting Approval'], ['awaiting_proof', 'Proof Needed'], ['paid', 'Approved'], ['failed', 'Rejected'], ['all', 'All'],
];

/** Payment Approvals — ang accounting ang nagve-verify ng payments na isinumite ng students. */
@Component({
  selector: 'app-accounting-payments',
  imports: [AppShell, Icon],
  templateUrl: './payments.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss', './payments.component.scss'],
})
export class AccountingPayments implements OnDestroy {
  private sanitizer = inject(DomSanitizer);
  private api = inject(PaymentService);
  readonly peso = peso;
  readonly date = formatDate;
  readonly tabs = TABS;

  data = signal<AccountingPaymentPage | null>(null);
  status = signal('awaiting_approval');
  q = signal('');
  page = signal(1);
  busy = signal<number | null>(null);
  rejecting = signal<number | null>(null);
  reason = signal('');
  msg = signal('');
  ok = signal(true);
  private timer: ReturnType<typeof setTimeout> | undefined;

  v = (e: Event) => (e.target as HTMLInputElement).value;
  st = (s: string) => TX_STATUS[s] ?? { label: s, cls: 'b-gray' };
  channel = (c: string | null) => (c ? CHANNEL[c] ?? c : '—');
  count = (s: string) => this.data()?.counts[s] ?? 0;

  private onNewPayment = (): void => this.load();
  constructor() { this.load(); window.addEventListener('ccdi:new-payment', this.onNewPayment); }

  thumbs = signal<Record<number, string>>({});
  private loadThumbs(items: AccountingPayment[]): void {
    Object.values(this.thumbs()).forEach((u) => URL.revokeObjectURL(u));
    this.thumbs.set({});
    for (const p of items.filter((i) => i.has_proof)) {
      this.api.paymentProof(p.id).subscribe({
        next: (b) => { if (b.type.startsWith('image/')) this.thumbs.update((m) => ({ ...m, [p.id]: URL.createObjectURL(b) })); },
        error: () => undefined,
      });
    }
  }

  load(): void {
    this.api.payments({ status: this.status(), q: this.q().trim(), page: this.page() }).subscribe({
      next: (r) => { this.data.set(r); this.loadThumbs(r.items); },
      error: () => this.flash('Could not load payments. Is the backend running?', false),
    });
  }
  setTab(s: string): void { this.status.set(s); this.page.set(1); this.rejecting.set(null); this.load(); }
  onSearch(v: string): void { this.q.set(v); clearTimeout(this.timer); this.timer = setTimeout(() => { this.page.set(1); this.load(); }, 350); }
  go(p: number): void { this.page.set(p); this.load(); }
  private flash(m: string, ok: boolean): void { this.msg.set(m); this.ok.set(ok); }

  // ---- proof review (makikita muna ang litrato bago mag-approve/reject)
  reviewing = signal<AccountingPayment | null>(null);
  proofUrl = signal<string | null>(null);
  proofPdf = signal<SafeResourceUrl | null>(null);
  proofLoading = signal(false);
  proofError = signal('');
  zoom = signal(false);
  private rawUrl: string | null = null;

  review(p: AccountingPayment): void {
    this.closeReview();
    this.reviewing.set(p); this.rejecting.set(null); this.reason.set('');
    if (p.gateway_verified && !p.has_proof) { this.proofError.set(''); this.proofLoading.set(false); return; }
    if (!p.has_proof) { this.proofError.set('This student has not uploaded a proof of payment yet.'); return; }
    this.proofLoading.set(true);
    this.api.paymentProof(p.id).subscribe({
      next: (blob) => {
        this.proofLoading.set(false);
        if (this.reviewing()?.id !== p.id) return;
        this.rawUrl = URL.createObjectURL(blob);
        if (blob.type === 'application/pdf') this.proofPdf.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.rawUrl));
        else this.proofUrl.set(this.rawUrl);
      },
      error: () => { this.proofLoading.set(false); this.proofError.set('Could not load the proof of payment.'); },
    });
  }

  closeReview(): void {
    if (this.rawUrl) URL.revokeObjectURL(this.rawUrl);
    this.rawUrl = null;
    this.reviewing.set(null); this.proofUrl.set(null); this.proofPdf.set(null);
    this.proofError.set(''); this.proofLoading.set(false); this.zoom.set(false); this.rejecting.set(null);
  }

  ngOnDestroy(): void { window.removeEventListener('ccdi:new-payment', this.onNewPayment); Object.values(this.thumbs()).forEach((u) => URL.revokeObjectURL(u)); clearTimeout(this.timer); this.closeReview(); }

  openFull(): void { if (this.rawUrl) window.open(this.rawUrl, '_blank'); }

  approve(p: AccountingPayment): void {
    if (!confirm(`Approve ${peso(p.amount)} from ${p.student_name}?\n\nThis updates the student's balance and issues an OR number.`)) return;
    this.busy.set(p.id); this.msg.set('');
    this.api.approve(p.id).subscribe({
      next: () => { this.busy.set(null); this.closeReview(); this.flash(`Approved ${peso(p.amount)} from ${p.student_name}.`, true); this.load(); window.dispatchEvent(new Event('ccdi:approvals-changed')); },
      error: (err: HttpErrorResponse) => { this.busy.set(null); this.flash(parseApiErrors(err).general || 'Could not approve this payment.', false); this.load(); },
    });
  }

  startReject(p: AccountingPayment): void { this.rejecting.set(p.id); this.reason.set(''); }

  reject(p: AccountingPayment): void {
    const reason = this.reason().trim();
    if (reason.length < 3) { this.flash('Please enter a reason for rejecting.', false); return; }
    this.busy.set(p.id); this.msg.set('');
    this.api.reject(p.id, reason).subscribe({
      next: () => { this.busy.set(null); this.closeReview(); this.flash(`Rejected the payment of ${p.student_name}.`, true); this.load(); window.dispatchEvent(new Event('ccdi:approvals-changed')); },
      error: (err: HttpErrorResponse) => { this.busy.set(null); this.flash(parseApiErrors(err).general || 'Could not reject this payment.', false); this.load(); },
    });
  }
}