import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppShell } from '../components/app-shell';
import { DASH_CSS } from '../components/dash-styles';
import { Icon } from '../components/icon';
import { STUDENT_CSS } from '../components/student-styles';
import { parseApiErrors } from '../core/api-errors';
import { formatDate, peso } from '../core/format';
import { AccountData, PaymentMethod, StudentService, Tx } from '../core/student.service';

interface PreviewLine {
  term_name: string; applied: number; fully_paid: boolean; processed: boolean; carried_forward: number;
  carried_to_term: string | null; remaining: number;
}

const MAX_BYTES = 5 * 1024 * 1024;
const cents = (n: number | string) => Math.round(Number(n) * 100);

/** Make Payment — katumbas ng Payment/Create.vue + ProofUpload.vue ng lumang system. */
@Component({
  selector: 'app-student-payment',
  imports: [AppShell, Icon, RouterLink],
  template: `
    <app-shell>
      <div class="wrap">
        <div class="hero">
          <div>
            <p class="eyebrow">My Account › Make Payment</p>
            <h1>Make a Payment</h1>
            <p class="sub">Submit your payment for accounting verification.</p>
          </div>
          <a class="btn" routerLink="/student/account"><app-icon name="arrow-left" [size]="16" /> Back to My Account</a>
        </div>

        @if (loadError()) {
          <div class="card empty">{{ loadError() }}</div>
        } @else if (a(); as a) {
          @if (success()) {
            <div class="alert green">
              <app-icon name="circle-check" [size]="22" />
              <div>
                <p class="t">Payment submitted!</p>
                <p>{{ success() }} Redirecting to your transaction history…</p>
              </div>
            </div>
          } @else {
            <div class="main3">
              <div class="col">
                @if (!a.assessment) {
                  <div class="alert amber"><div><p class="t">No active assessment found</p><p>Please contact the accounting office to create your assessment first.</p></div></div>
                } @else if (outstanding() <= 0) {
                  <div class="alert green"><app-icon name="circle-check" [size]="22" /><div><p class="t">Account fully paid!</p><p>You have no outstanding balance.</p></div></div>
                }

                @if (awaitingProof().length) {
                  <div class="alert red">
                    <app-icon name="triangle-alert" [size]="20" />
                    <div>
                      <p class="t">Action required — proof not uploaded</p>
                      <p>You started a payment but did not upload your receipt. Accounting <b>cannot see it</b> until you upload proof. Upload it or cancel it.</p>
                      @for (p of awaitingProof(); track p.id) {
                        <div class="pend-row">
                          <span><b>{{ p.term_name }}</b> · <span class="mono">{{ p.bank_reference }}</span> · <b>{{ peso(p.amount) }}</b></span>
                          <span class="actions">
                            <label class="btn red sm2" [attr.aria-disabled]="busyId() === p.id">
                              <app-icon name="upload" [size]="13" /> {{ busyId() === p.id ? 'Working…' : 'Upload Proof' }}
                              <input type="file" accept=".jpg,.jpeg,.png,.pdf" hidden (change)="uploadFor(p, $event)" />
                            </label>
                            <button type="button" class="btn outline-red sm2" [disabled]="busyId() === p.id" (click)="cancel(p)"><app-icon name="circle-x" [size]="13" /> Cancel</button>
                          </span>
                        </div>
                      }
                      @if (rowError()) { <p class="xs" style="margin-top:.5rem"><b>{{ rowError() }}</b></p> }
                    </div>
                  </div>
                }

                @if (awaitingApproval().length) {
                  <div class="alert blue">
                    <app-icon name="clock" [size]="20" />
                    <div>
                      <p class="t">Awaiting accounting review</p>
                      @for (p of awaitingApproval(); track p.id) {
                        <div class="pend-row"><span>{{ p.term_name }} ({{ p.bank_reference }})</span><b>{{ peso(p.amount) }}</b></div>
                      }
                      <p class="xs" style="margin-top:.5rem"><i>Your proof was submitted. Wait for accounting to verify before paying the same term again.</i></p>
                    </div>
                  </div>
                }

                @if (a.assessment && outstanding() > 0) {
                  <div class="card pad form">
                    <h2 class="form-title">Payment Details</h2>

                    <div class="form-grid">
                      <div class="field full">
                        <label class="ui-label" for="term">Payment Term <span class="req">*</span></label>
                        <select id="term" class="ui-select" [disabled]="effective() <= 0" (change)="pickTerm(+v($event))">
                          <option value="" [selected]="!termId()">— Select a term —</option>
                          @for (t of terms(); track t.id) {
                            <option [value]="t.id" [disabled]="!t.selectable" [selected]="termId() === t.id">
                              {{ t.term_name }} — {{ t.hasPending ? 'Pending ' + peso(t.pendingAmount) : 'Balance ' + peso(t.balance) }}{{ !t.selectable && !t.hasPending ? ' (pay previous term first)' : '' }}
                            </option>
                          }
                        </select>
                        <span class="hint">Terms are paid in order. Only the first unpaid term can be selected.</span>
                        @if (fe()['selected_term_id']) { <span class="field-error">{{ fe()['selected_term_id'] }}</span> }
                      </div>

                      <div class="field">
                        <label class="ui-label" for="amt">Amount (₱) <span class="req">*</span></label>
                        <input id="amt" class="ui-input" type="number" step="0.01" min="1" placeholder="0.00" [disabled]="!termId()" [value]="amount()" (input)="amount.set(v($event))" />
                        <span class="hint">
                          Term balance: <b>{{ selected() ? peso(selected()!.balance) : '—' }}</b> · Max: <b class="blue">{{ peso(effective() / 100) }}</b>
                          @if (pendingCents() > 0) { <span class="amber">(excludes {{ peso(pendingCents() / 100) }} awaiting approval)</span> }
                        </span>
                        @if (fe()['amount']) { <span class="field-error">{{ fe()['amount'] }}</span> }
                      </div>

                      <div class="field">
                        <label class="ui-label" for="date">Payment Date <span class="req">*</span></label>
                        <input id="date" class="ui-input" type="date" [max]="today" [value]="paidAt()" (input)="paidAt.set(v($event))" />
                        @if (fe()['paid_at']) { <span class="field-error">{{ fe()['paid_at'] }}</span> }
                      </div>
                    </div>

                    @if (preview().length) {
                      <div class="infobox preview">
                        <p class="sec" style="margin-bottom:.5rem"><app-icon name="clock" [size]="14" /> How your payment will be applied</p>
                        @for (l of preview(); track l.term_name) {
                          <div class="pl" [class.ok]="l.fully_paid" [class.cf]="l.processed">
                            <div class="plrow">
                              <span><b>{{ l.term_name }}</b>
                                @if (l.fully_paid) { <span class="badge b-green">Paid</span> }
                                @else if (l.processed) { <span class="badge b-blue">Carried Forward</span> }
                                @else { <span class="badge b-yellow">Partial</span> }
                              </span>
                              <b class="blue">−{{ peso(l.applied) }}</b>
                            </div>
                            @if (l.processed && l.carried_forward > 0) {
                              <p class="xs">↪ {{ peso(l.carried_forward) }} remaining will carry forward to <b>{{ l.carried_to_term ?? 'the next term' }}</b>. This term will be closed.</p>
                            } @else if (!l.fully_paid && l.remaining > 0) {
                              <p class="xs">{{ peso(l.remaining) }} remains on this term.</p>
                            }
                          </div>
                        }
                      </div>
                    }

                    <div class="form-grid">
                      <div class="field full">
                        <label class="ui-label" for="method">Payment Method</label>
                        <select id="method" class="ui-select" (change)="method.set(v($event))">
                          @for (m of methods(); track m.value) { <option [value]="m.value" [selected]="method() === m.value">{{ m.label }}</option> }
                        </select>
                        @if (fe()['payment_method']) { <span class="field-error">{{ fe()['payment_method'] }}</span> }
                      </div>
                    </div>

                    <div class="infobox">
                      <p class="t2">Send your payment to this account:</p>
                      @if (m()?.account_number) {
                        <div class="kvrow"><span>{{ m()!.value === 'gcash' ? 'Wallet' : 'Bank' }}</span><b>{{ m()!.bank_name }}</b></div>
                        <div class="kvrow"><span>Account Name</span><b>{{ m()!.account_name }}</b></div>
                        <div class="kvrow"><span>{{ m()!.value === 'gcash' ? 'Mobile Number' : 'Account Number' }}</span><b class="mono">{{ m()!.account_number }}</b></div>
                      } @else {
                        <p class="sm">Please ask the accounting office for the official {{ m()?.label ?? 'payment' }} details.</p>
                      }
                      <p class="xs muted" style="margin-top:.5rem">After paying, enter the reference number below and attach a screenshot or photo of your receipt.</p>
                    </div>

                    <div class="form-grid">
                      <div class="field">
                        <label class="ui-label" for="ref">Reference Number <span class="req">*</span></label>
                        <input id="ref" class="ui-input" type="text" maxlength="100" placeholder="e.g. 202504191234567" [value]="reference()" (input)="reference.set(v($event))" />
                        <span class="hint">Found on your bank or GCash receipt.</span>
                        @if (fe()['reference_number']) { <span class="field-error">{{ fe()['reference_number'] }}</span> }
                      </div>

                      <div class="field">
                        <label class="ui-label" for="proof">Proof of Payment</label>
                        <input id="proof" class="ui-input file" type="file" accept=".jpg,.jpeg,.png,.pdf" (change)="pickFile($event)" />
                        <span class="hint">{{ file() ? file()!.name : 'JPG, PNG or PDF, max 5MB. You can also upload it later.' }}</span>
                        @if (fe()['proof'] || fileError()) { <span class="field-error">{{ fe()['proof'] || fileError() }}</span> }
                      </div>

                      <div class="field full">
                        <label class="ui-label" for="notes">Notes <span class="muted xs">(optional)</span></label>
                        <input id="notes" class="ui-input" type="text" maxlength="255" placeholder="e.g. Transferred via BDO online banking" [value]="notes()" (input)="notes.set(v($event))" />
                      </div>
                    </div>

                    @if (clientError() && touched()) { <div class="alert red"><div>{{ clientError() }}</div></div> }
                    @if (serverError()) { <div class="alert red"><app-icon name="triangle-alert" [size]="16" /><div>{{ serverError() }}</div></div> }

                    <button type="button" class="btn red wide" [disabled]="submitting() || !!clientError()" (click)="submit()">
                      @if (submitting()) { <app-icon name="loader" [size]="16" /> Submitting… }
                      @else { {{ file() ? 'Submit Payment' : 'Submit Payment (upload proof later)' }} {{ amountNum() > 0 ? '· ' + peso(amountNum()) : '' }} }
                    </button>
                    <p class="xs muted ctr">Accounting will verify your payment. Your balance updates once it is approved.</p>
                  </div>
                }
              </div>

              <div class="col">
                @if (a.assessment) {
                  <div class="card pad">
                    <p class="sec">Assessment</p>
                    <div class="kvrow"><span>Number</span><b class="mono">{{ a.assessment.assessment_number }}</b></div>
                    <div class="kvrow"><span>Term</span><b>{{ a.assessment.semester }} · {{ a.assessment.school_year }}</b></div>
                    <div class="kvrow"><span>Year Level</span><b>{{ a.assessment.year_level }}</b></div>
                    <div class="kvrow top"><span>Total Assessment</span><b>{{ peso(a.assessment.total_assessment) }}</b></div>
                    <div class="kvrow"><span>Outstanding</span><b class="red">{{ peso(outstanding() / 100) }}</b></div>
                  </div>
                }
                @if (a.paymentTerms.length) {
                  <div class="card pad">
                    <p class="sec">Payment Schedule</p>
                    <div class="sched">
                      @for (t of a.paymentTerms; track t.id) {
                        <div class="srow" [class.paid]="t.balance <= 0" [class.next]="t.id === firstUnpaidId()">
                          <span class="sl"><app-icon [name]="t.balance <= 0 ? 'circle-check' : 'clock'" [size]="14" /> {{ t.term_name }}</span>
                          <span class="sr">
                            <b>{{ t.balance <= 0 ? '✓ Paid' : peso(t.balance) }}</b>
                            @if (t.due_date && t.balance > 0) { <small [class.red]="isPast(t.due_date)">{{ date(t.due_date) }}</small> }
                          </span>
                        </div>
                      }
                    </div>
                  </div>
                }
                <div class="card pad">
                  <p class="sec">Student</p>
                  <p class="name">{{ a.student.name }}</p>
                  <p class="xs muted mono">{{ a.student.student_number }}</p>
                  <p class="xs muted">{{ a.student.course }} · {{ a.student.year_level }}</p>
                </div>
              </div>
            </div>
          }
        } @else {
          <div class="card empty">Loading…</div>
        }
      </div>
    </app-shell>
  `,
  styles: [
    DASH_CSS,
    STUDENT_CSS,
    `
    .col { display: flex; flex-direction: column; gap: 1rem; min-width: 0; }
    .form { display: flex; flex-direction: column; gap: 1.25rem; }
    .form-title { font-size: 1rem; font-weight: 700; color: #1e3a8a; padding-bottom: .75rem; border-bottom: 2px solid #fecaca; }
    .actions { display: inline-flex; gap: .5rem; flex-wrap: wrap; }
    .ui-input.file { height: auto; padding: .4rem .5rem; }
    .btn.wide { width: 100%; padding: .75rem 1rem; font-size: .9375rem; }
    .ctr { text-align: center; }
    .t2 { font-size: .875rem; font-weight: 600; color: #1e3a8a; margin-bottom: .5rem; }
    .kvrow { display: flex; justify-content: space-between; gap: 1rem; font-size: .875rem; padding: .25rem 0; }
    .kvrow span { color: var(--muted-foreground); } .kvrow.top { border-top: 1px solid var(--border); margin-top: .375rem; padding-top: .5rem; }
    .preview .pl { border-radius: .5rem; padding: .5rem .75rem; margin-top: .5rem; background: #fffbeb; border: 1px solid #fde68a; font-size: .875rem; }
    .preview .pl.ok { background: #ecfdf5; border-color: #a7f3d0; } .preview .pl.cf { background: #dbeafe; border-color: #bfdbfe; }
    .plrow { display: flex; justify-content: space-between; gap: .5rem; } .plrow .badge { margin-left: .5rem; }
    .sched { display: flex; flex-direction: column; gap: .5rem; }
    .srow { display: flex; justify-content: space-between; align-items: center; gap: .5rem; border-radius: .625rem; padding: .5rem .75rem; background: #f9fafb; font-size: .8125rem; }
    .srow.paid { background: #ecfdf5; color: #047857; } .srow.next { background: #eff6ff; box-shadow: inset 0 0 0 1px #93c5fd; }
    .sl { display: flex; align-items: center; gap: .5rem; } .sr { display: flex; flex-direction: column; align-items: flex-end; } .sr small { font-size: .6875rem; color: var(--muted-foreground); }
    .sr small.red { color: #dc2626; }
    label.btn[aria-disabled='true'] { opacity: .5; pointer-events: none; }
  `,
  ],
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
  method = signal('bank_transfer');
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

  m = computed(() => this.methods().find((x) => x.value === this.method()) ?? null);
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
    if (!this.reference().trim()) return 'Please enter your payment reference number.';
    if (this.fileError()) return this.fileError();
    return null;
  });

  constructor() {
    this.reload(true);
    this.api.methods().subscribe({ next: (r) => this.methods.set(r.methods), error: () => undefined });
  }

  private reload(first = false): void {
    this.api.account().subscribe({
      next: (r) => {
        this.a.set(r);
        if (first) {
          const wanted = Number(this.route.snapshot.queryParamMap.get('term'));
          const t = this.terms().find((x) => x.id === wanted && x.selectable) ?? this.terms().find((x) => x.selectable);
          if (t) this.pickTerm(t.id);
        }
      },
      error: () => this.loadError.set('Could not load your account. Is the backend running?'),
    });
  }

  pickTerm(id: number): void {
    this.termId.set(id || null);
    const t = this.terms().find((x) => x.id === id);
    this.amount.set(t ? (Math.min(cents(t.balance), this.effective()) / 100).toFixed(2) : '');
  }

  pickFile(e: Event): void {
    const f = (e.target as HTMLInputElement).files?.[0] ?? null;
    this.fileError.set('');
    if (f && f.size > MAX_BYTES) { this.fileError.set('The file may not be greater than 5MB.'); this.file.set(null); return; }
    if (f && !/\.(jpe?g|png|pdf)$/i.test(f.name)) { this.fileError.set('The proof must be a JPG, PNG or PDF.'); this.file.set(null); return; }
    this.file.set(f);
  }

  submit(): void {
    this.touched.set(true);
    if (this.clientError() || this.submitting()) return;
    this.fe.set({}); this.serverError.set(''); this.submitting.set(true);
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

  uploadFor(p: Tx, e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    if (f.size > MAX_BYTES) { this.rowError.set('The file may not be greater than 5MB.'); return; }
    this.rowError.set(''); this.busyId.set(p.id);
    this.api.uploadProof(p.id, f).subscribe({
      next: () => { this.busyId.set(null); this.reload(); },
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