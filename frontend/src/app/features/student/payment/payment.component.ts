import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal, DestroyRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { ProofPicker } from '../../../shared/components/proof-picker/proof-picker.component';
import { parseApiErrors } from '../../../core/api-errors';
import { formatDate, peso } from '../../../core/format';
import { AccountData, PaymentMethod, Tx } from '../../../shared/models/payment.model';
import { StudentService } from '../services/student.service';

interface PreviewLine {
  term_name: string; applied: number; fully_paid: boolean; processed: boolean; carried_forward: number;
  carried_to_term: string | null; remaining: number;
}

const cents = (n: number | string) => Math.round(Number(n) * 100);

/** Make Payment — katumbas ng Payment/Create.vue + ProofUpload.vue ng lumang system. */
@Component({
  selector: 'app-student-payment',
  imports: [AppShell, Icon, RouterLink, ProofPicker],
  templateUrl: './payment.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss', './payment.component.scss'],
})
export class StudentPayment {
  private api = inject(StudentService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  readonly peso = peso;
  readonly date = formatDate;
  readonly today = new Date().toISOString().slice(0, 10);

  a = signal<AccountData | null>(null);
  methods = signal<PaymentMethod[]>([]);
  loadError = signal('');

  termId = signal<number | null>(null);
  amount = signal('');
  /** 'online' = PayMongo (GCash / Maya / Card). Ang iba ay galing sa /payment-methods ng backend. */
  method = signal('online');
  isOnline = computed(() => this.method() === 'online');
  options = computed(() => [{ value: 'online', label: 'GCash / Maya / Card (Online)' }, ...this.methods().map((x) => ({ value: x.value, label: x.label }))]);
  /** May naghihintay na bayad sa unang unpaid term: bawal munang magbayad ulit. */
  locked = computed(() => !!this.terms()[0]?.hasPending);
  reference = signal('');
  paidAt = signal(this.today);
  notes = signal('');
  file = signal<File | null>(null);
  fileError = signal('');
  touched = signal(false);

  submitting = signal(false);
  success = signal('');
  fe = signal<Record<string, string>>({});
  serverError = signal('');
  busyId = signal<number | null>(null);
  rowError = signal('');

  m = computed(() => this.isOnline() ? null : (this.methods().find((x) => x.value === this.method()) ?? null));
  amountNum = computed(() => { const n = Number(this.amount()); return isFinite(n) && n > 0 ? n : 0; });
  v = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value;
  isPast = (d: string) => new Date(d).getTime() < Date.now() - 86_400_000;

  awaitingProof = computed(() => (this.a()?.pendingPayments ?? []).filter((p) => p.status === 'awaiting_proof'));
  awaitingApproval = computed(() => (this.a()?.pendingPayments ?? []).filter((p) => p.status === 'awaiting_approval'));
  outstanding = computed(() => (this.a()?.paymentTerms ?? []).reduce((s, t) => s + cents(t.balance), 0));
  pendingCents = computed(() => (this.a()?.pendingPayments ?? []).reduce((s, p) => s + cents(p.amount), 0));
  effective = computed(() => Math.max(0, this.outstanding() - this.pendingCents()));
  firstUnpaidId = computed(() => (this.a()?.paymentTerms ?? []).filter((t) => t.balance > 0).sort((x, y) => x.term_order - y.term_order)[0]?.id ?? null);

  terms = computed(() => {
    const open = this.a()?.pendingPayments ?? [];
    return (this.a()?.paymentTerms ?? [])
      .filter((t) => t.balance > 0)
      .sort((x, y) => x.term_order - y.term_order)
      .map((t, i) => {
        const pendingAmount = open.filter((p) => p.selected_term_id === t.id).reduce((s, p) => s + p.amount, 0);
        return { ...t, hasPending: pendingAmount > 0, pendingAmount, selectable: i === 0 && pendingAmount === 0 };
      });
  });
  selected = computed(() => this.terms().find((t) => t.id === this.termId()) ?? null);

  /** Kapareho ng allocatePaymentAcrossTerms ng backend (sequential + close-and-carry). */
  preview = computed<PreviewLine[]>(() => {
    const sel = this.selected();
    const amt = cents(this.amountNum());
    if (!sel || amt <= 0 || amt > this.effective()) return [];
    const eligible = (this.a()?.paymentTerms ?? [])
      .filter((t) => t.balance > 0 && t.term_order >= sel.term_order)
      .sort((x, y) => x.term_order - y.term_order);
    const lines: PreviewLine[] = [];
    let left = amt;
    for (const t of eligible) {
      if (left <= 0) break;
      const before = cents(t.balance);
      const applied = Math.min(left, before);
      lines.push({ term_name: t.term_name, applied: applied / 100, fully_paid: before - applied === 0, processed: false, carried_forward: 0, carried_to_term: null, remaining: (before - applied) / 100 });
      left -= applied;
    }
    for (const l of lines) {
      if (l.fully_paid || l.remaining <= 0) continue;
      const cur = eligible.find((t) => t.term_name === l.term_name)!;
      const next = (this.a()?.paymentTerms ?? []).filter((t) => t.balance > 0 && t.term_order > cur.term_order).sort((x, y) => x.term_order - y.term_order)[0];
      if (next) { l.processed = true; l.carried_forward = l.remaining; l.carried_to_term = next.term_name; l.remaining = 0; }
    }
    return lines;
  });

  clientError = computed<string | null>(() => {
    if (!this.termId()) return 'Please select a payment term.';
    if (this.amountNum() <= 0) return 'Please enter a valid payment amount.';
    if (cents(this.amountNum()) > this.effective()) return `Amount exceeds your payable balance of ${peso(this.effective() / 100)}.`;
    if (this.isOnline()) return this.amountNum() < 20 ? 'The minimum online payment is ₱20.' : null;
    if (!this.reference().trim()) return 'Please enter your payment reference number.';
    if (this.fileError()) return this.fileError();
    if (!this.file()) return 'Please upload or take a photo of your proof of payment.';
    return null;
  });

  constructor() {
    this.returnFromPaymongo();
    this.reload(true);
    this.api.methods().subscribe({ next: (r) => this.methods.set(r.methods), error: () => undefined });
    // kusang mag-update kapag inaprubahan o ni-reject na ng Cashier
    const timer = setInterval(() => { if (this.awaitingApproval().length) this.reload(); }, 15000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private reload(first = false): void {
    this.api.account().subscribe({
      next: (r) => {
        this.a.set(r);
        if (!first && !this.selected()?.selectable) {
          const next = this.terms().find((x) => x.selectable);
          if (next) this.pickTerm(next.id);
        }
        if (first) {
          const wanted = Number(this.route.snapshot.queryParamMap.get('term'));
          const t = this.terms().find((x) => x.id === wanted && x.selectable) ?? this.terms().find((x) => x.selectable);
          if (t) this.pickTerm(t.id);
        }
      },
      error: () => this.loadError.set('Could not load your account. Is the backend running?'),
    });
  }

  notice = signal('');

  /** Iisang button para sa lahat: online -> PayMongo checkout, iba -> isumite ang ref no. + proof. */
  go(): void {
    this.touched.set(true);
    if (this.clientError() || this.submitting()) return;
    this.fe.set({}); this.serverError.set(''); this.submitting.set(true);
    if (this.isOnline()) this.payOnline(); else this.submit();
  }

  private payOnline(): void {
    this.api.checkout(this.amountNum(), this.termId()!).subscribe({
      next: (r) => window.location.assign(r.checkout_url),
      error: (err: HttpErrorResponse) => { this.submitting.set(false); this.serverError.set(parseApiErrors(err).general); },
    });
  }

  private returnFromPaymongo(): void {
    const q = this.route.snapshot.queryParamMap;
    const tx = Number(q.get('tx'));
    const result = q.get('paymongo');
    if (!tx || !result) return;
    this.api.finishCheckout(tx, result === 'success' ? 'verify' : 'cancel').subscribe({
      next: (r) => {
        this.notice.set(r.status === 'awaiting_proof' ? 'Payment received by PayMongo. Enter your reference number and upload your receipt below so accounting can verify it.'
          : r.status === 'awaiting_approval' ? 'Payment received. It is now awaiting cashier approval.'
          : r.status === 'paid' ? 'Your payment has been approved.'
          : r.status === 'cancelled' ? 'Online payment cancelled. You were not charged.'
          : 'Your payment is still being confirmed. Refresh this page in a moment.');
        this.reload(true);
        this.router.navigate([], { queryParams: {}, replaceUrl: true });
      },
      error: () => this.notice.set('Could not confirm your payment yet. Refresh this page to try again.'),
    });
  }

  pickTerm(id: number): void {
    this.termId.set(id || null);
    const t = this.terms().find((x) => x.id === id);
    this.amount.set(t ? (Math.min(cents(t.balance), this.effective()) / 100).toFixed(2) : '');
  }

  private submit(): void {
    const fd = new FormData();
    fd.append('amount', this.amountNum().toFixed(2));
    fd.append('selected_term_id', String(this.termId()));
    fd.append('payment_method', this.method());
    fd.append('reference_number', this.reference().trim());
    fd.append('paid_at', this.paidAt());
    fd.append('notes', this.notes().trim());
    const f = this.file();
    if (f) fd.append('proof', f);
    this.api.submit(fd).subscribe({
      next: (r) => {
        this.success.set(r.status === 'awaiting_approval' ? 'Your payment is now awaiting accounting verification.' : 'Your payment was saved, but accounting cannot see it until you upload your proof.');
        setTimeout(() => this.router.navigateByUrl('/student/transactions'), 1800);
      },
      error: (err: HttpErrorResponse) => {
        const e = parseApiErrors(err);
        this.fe.set(e.fields); this.serverError.set(e.general); this.submitting.set(false);
        if (err.status === 409) this.reload();
      },
    });
  }

  rowRefs = signal<Record<number, string>>({});
  rowFiles = signal<Record<number, File | null>>({});
  setRowRef(id: number, v: string): void { this.rowRefs.update((m) => ({ ...m, [id]: v })); }
  setRowFile(id: number, f: File | null): void { this.rowFiles.update((m) => ({ ...m, [id]: f })); }

  /** Isumite ang ref no. + resibo para sa bayad na nakabinbin ang proof (kasama ang bayad online). */
  submitProof(p: Tx): void {
    const f = this.rowFiles()[p.id];
    const ref = (this.rowRefs()[p.id] ?? '').trim();
    if (p.gateway_verified && !ref) { this.rowError.set('Please enter the reference number from your payment receipt.'); return; }
    if (!f) { this.rowError.set('Please upload or take a photo of your proof of payment.'); return; }
    this.rowError.set(''); this.busyId.set(p.id);
    this.api.uploadProof(p.id, f, p.gateway_verified ? ref : undefined).subscribe({
      next: () => { this.busyId.set(null); this.setRowFile(p.id, null); this.reload(); },
      error: (err: HttpErrorResponse) => { this.busyId.set(null); const x = parseApiErrors(err); this.rowError.set(Object.values(x.fields)[0] || x.general); },
    });
  }

  cancel(p: Tx): void {
    if (!confirm(`Cancel this payment?\n\nReference: ${p.bank_reference}\nAmount: ${peso(p.amount)}\n\nThis frees ${p.term_name} so you can submit a new payment.`)) return;
    this.rowError.set(''); this.busyId.set(p.id);
    this.api.cancel(p.id).subscribe({
      next: () => { this.busyId.set(null); this.reload(true); },
      error: (err: HttpErrorResponse) => { this.busyId.set(null); this.rowError.set(parseApiErrors(err).general); },
    });
  }
}