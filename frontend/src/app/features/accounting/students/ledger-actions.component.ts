import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate, peso } from '../../../core/format';

interface Tx { id: number; kind: string; status: string; description: string; or_number: string | null; reference: string; amount: number; created_at: string }
interface Flags { can_adjust?: boolean; can_refund?: boolean; can_void?: boolean }
type Mode = 'adjust' | 'refund' | 'void';

/** Adjustment, refund at void ng resibo para sa isang student. Ang mga puwedeng gawin ay ayon sa position ng staff. */
@Component({
  selector: 'app-ledger-actions',
  imports: [],
  template: `
    @if (flags().can_adjust || flags().can_refund || flags().can_void) {
      <section class="k-box pane" aria-labelledby="la-h">
        <div>
          <h2 id="la-h" class="k-h2">Adjustments, refunds and voids</h2>
          <p class="k-hint">Current balance: <b>{{ peso(balance()) }}</b>. Pick what you need to do. Nothing is deleted: every entry stays in the ledger with who posted it and why.</p>
        </div>

        @if (!mode()) {
          <div class="opts">
            @for (o of options; track o.m) {
              <button type="button" class="opt" [disabled]="!allowed(o.m) || !ready(o.m)" (click)="start(o.m)">
                <span class="oh"><b>{{ o.title }}</b><i [class]="'eff ' + o.tone">{{ o.effect }}</i></span>
                <span class="od">{{ o.desc }}</span>
                <span class="ex">Example: {{ o.example }}</span>
                <small class="who">
                  @if (!allowed(o.m)) { Only the {{ o.who }} can do this. }
                  @else if (!ready(o.m)) { {{ o.none }} }
                  @else { Done by the {{ o.who }}. }
                </small>
              </button>
            }
          </div>
        } @else {
          <form class="box" (submit)="$event.preventDefault(); submit()" aria-label="Post entry">
            <div class="fh">
              <h3>{{ titleOf(mode()!) }}</h3>
              <button type="button" class="k-btn k-btn--sm" (click)="cancel()">Back</button>
            </div>

            @if (mode() === 'void') {
              <div class="k-field">
                <span class="lbl">Entry to cancel</span>
                <ul class="vl">
                  @for (t of voidable(); track t.id) {
                    <li>
                      <label>
                        <input type="radio" name="vt" [checked]="target()?.id === t.id" (change)="target.set(t)" />
                        <span class="lt"><b>{{ t.description }}</b><small>{{ kindLabel(t.kind) }}, {{ t.or_number ? 'OR ' + t.or_number : 'Ref ' + t.reference }}, {{ date(t.created_at) }}</small></span>
                        <span class="la">{{ peso(t.amount) }}</span>
                      </label>
                    </li>
                  }
                </ul>
              </div>
            } @else {
              <div class="grid">
                @if (mode() === 'refund') {
                  <div class="k-field">
                    <label for="la-p">Payment to refund</label>
                    <select id="la-p" class="k-select" [value]="paymentId()" (change)="paymentId.set(val($event))">
                      @for (p of payments(); track p.id) { <option [value]="p.id" [selected]="paymentId() === '' + p.id">OR {{ p.or_number }}, {{ peso(p.amount) }}, {{ date(p.created_at) }}</option> }
                    </select>
                  </div>
                  <div class="k-field">
                    <label for="la-m">Money given back by</label>
                    <select id="la-m" class="k-select" [value]="method()" (change)="method.set(val($event))"><option value="cash">Cash</option><option value="gcash">GCash</option><option value="bank">Bank transfer</option></select>
                  </div>
                }
                <div class="k-field">
                  <label for="la-a">Amount (₱)</label>
                  <input id="la-a" class="k-input" type="number" min="1" step="0.01" [max]="maxAmount()" [value]="amount()" (input)="amount.set(val($event))" placeholder="0.00" />
                  <small class="k-hint">From ₱1.00 up to {{ peso(maxAmount()) }}{{ mode() === 'adjust' ? ', the remaining balance' : ', the amount of this payment' }}.</small>
                </div>
              </div>
            }

            <div class="k-field">
              <label for="la-r">Reason (required)</label>
              <input id="la-r" class="k-input" maxlength="200" [value]="reason()" (input)="reason.set(val($event))" [placeholder]="hintOf(mode()!)" />
            </div>

            @if (after(); as a) {
              <p class="prev" aria-live="polite">Balance: <b>{{ peso(balance()) }}</b> → <b [class.up]="a > balance()" [class.down]="a < balance()">{{ peso(a) }}</b>
                ({{ a > balance() ? 'goes up by ' + peso(a - balance()) : 'goes down by ' + peso(balance() - a) }})</p>
            }
            @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
            <div class="btns">
              <button type="submit" class="k-btn k-btn--primary" [disabled]="busy()">{{ busy() ? 'Saving…' : actionOf(mode()!) }}</button>
              <button type="button" class="k-btn" (click)="cancel()">Cancel</button>
            </div>
          </form>
        }
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .pane { padding: 1.25rem 1.5rem; display: flex; flex-direction: column; gap: 1rem; }
    .pane .k-hint b { color: var(--foreground); }
    .opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(15rem, 1fr)); gap: .75rem; }
    .opt { all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; gap: .375rem; padding: 1rem; border: 1px solid var(--line); border-radius: .75rem; background: var(--card, #fff); }
    .opt:hover:not(:disabled), .opt:focus-visible { border-color: var(--brand, #1e3a8a); box-shadow: 0 0 0 3px var(--brand-soft); }
    .opt:disabled { cursor: not-allowed; opacity: .55; }
    .oh { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
    .eff { font-style: normal; font-size: .75rem; font-weight: 600; padding: .125rem .5rem; border-radius: 999px; white-space: nowrap; }
    .eff.down { background: #dcfce7; color: #166534; } .eff.up { background: #fee2e2; color: #991b1b; } .eff.undo { background: #e0e7ff; color: #3730a3; }
    .od { font-size: .9375rem; } .ex { font-size: .8125rem; color: var(--muted-foreground); }
    .who { font-size: .8125rem; color: var(--muted-foreground); border-top: 1px solid var(--line); padding-top: .375rem; margin-top: .25rem; }
    .box { display: flex; flex-direction: column; gap: 1rem; padding: 1rem; border-radius: .75rem; background: var(--brand-soft); }
    .fh { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: 1rem; }
    .lbl { font-weight: 600; }
    .prev { padding: .75rem 1rem; border-radius: .5rem; background: var(--card, #fff); font-variant-numeric: tabular-nums; }
    .up { color: var(--bad, #dc2626); } .down { color: #059669; }
    .err { color: var(--bad); font-size: .9375rem; }
    .btns { display: flex; flex-wrap: wrap; gap: .5rem; }
    .vl { list-style: none; margin: 0; padding: 0; background: var(--card, #fff); border-radius: .5rem; }
    .vl label { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: .75rem; padding: .75rem 1rem; cursor: pointer; }
    .vl li + li { border-top: 1px solid var(--line); }
    .lt { display: flex; flex-direction: column; } .lt small { color: var(--muted-foreground); font-size: .8125rem; }
    .la { font-variant-numeric: tabular-nums; font-weight: 600; }
  `,
})
export class LedgerActions {
  private http = inject(HttpClient);
  readonly peso = peso;
  readonly date = formatDate;
  readonly val = (e: Event) => (e.target as HTMLInputElement).value;

  sid = input.required<number>();
  rows = input.required<Tx[]>();
  flags = input.required<Flags>();
  balance = input.required<number>();
  saved = output<string>();

  mode = signal<Mode | null>(null);
  target = signal<Tx | null>(null);
  amount = signal('');
  reason = signal('');
  method = signal('cash');
  paymentId = signal('');
  busy = signal(false);
  error = signal('');

  payments = computed(() => this.rows().filter((t) => t.kind === 'payment' && t.status === 'paid'));
  voidable = computed(() => this.rows().filter((t) => ['payment', 'adjustment', 'refund'].includes(t.kind) && t.status === 'paid'));

  /** Ang tatlong puwedeng gawin, may simpleng paliwanag para hindi malito ang staff. */
  readonly options: { m: Mode; title: string; effect: string; tone: string; desc: string; example: string; who: string; none: string }[] = [
    { m: 'adjust', title: 'Reduce the balance', effect: 'Balance goes down', tone: 'down',
      desc: 'Lower what the student owes without a payment (Adjustment).', example: 'a late scholarship or discount, or a charge that was too high.',
      who: 'Accounting Staff', none: 'The student has no balance left to reduce.' },
    { m: 'refund', title: 'Give money back', effect: 'Balance goes up', tone: 'up',
      desc: 'Return part or all of a payment the student made (Refund).', example: 'the student paid too much or dropped the course.',
      who: 'Cashier', none: 'The student has no payments to refund.' },
    { m: 'void', title: 'Cancel a wrong entry', effect: 'Undoes the entry', tone: 'undo',
      desc: 'Cancel a payment, adjustment or refund that was recorded by mistake (Void).', example: 'wrong amount, wrong student, or a mistaken adjustment.',
      who: 'Cashier', none: 'There are no entries to cancel.' },
  ];

  allowed(m: Mode): boolean { const f = this.flags(); return m === 'adjust' ? !!f.can_adjust : m === 'refund' ? !!f.can_refund : !!f.can_void; }
  ready(m: Mode): boolean { return m === 'adjust' ? this.balance() > 0 : m === 'refund' ? this.payments().length > 0 : this.voidable().length > 0; }
  titleOf(m: Mode): string { return m === 'adjust' ? 'Reduce the balance (Adjustment)' : m === 'refund' ? 'Give money back (Refund)' : 'Cancel a wrong entry (Void)'; }
  actionOf(m: Mode): string { return m === 'adjust' ? 'Reduce balance' : m === 'refund' ? 'Record refund' : 'Cancel this entry'; }
  hintOf(m: Mode): string { return m === 'adjust' ? 'Example: CHED scholarship approved late' : m === 'refund' ? 'Example: overpayment returned to student' : 'Example: amount was entered wrong'; }
  kindLabel(k: string): string { return ({ payment: 'Payment', adjustment: 'Adjustment', refund: 'Refund' } as Record<string, string>)[k] ?? k; }

  /** Pinakamalaking puwedeng ilagay: natitirang balance (adjustment) o halaga ng napiling bayad (refund). */
  maxAmount = computed(() => {
    if (this.mode() === 'refund') return this.payments().find((p) => '' + p.id === this.paymentId())?.amount ?? 0;
    return this.balance();
  });

  /** Magiging balance pagkatapos, para makita muna bago i-save. */
  after = computed<number | null>(() => {
    const m = this.mode(), b = this.balance();
    if (m === 'void') {
      const t = this.target();
      if (!t) return null;
      return t.kind === 'refund' ? b - t.amount : b + t.amount;
    }
    const a = Number(this.amount());
    if (!(a > 0)) return null;
    return m === 'adjust' ? b - a : b + a;
  });

  start(m: Mode): void {
    this.mode.set(m); this.target.set(null); this.error.set(''); this.amount.set(''); this.reason.set('');
    this.paymentId.set(String(this.payments()[0]?.id ?? ''));
  }
  cancel(): void { this.mode.set(null); this.target.set(null); this.error.set(''); }

  submit(): void {
    const m = this.mode();
    if (!m || this.busy()) return;
    const reason = this.reason().trim();
    if (reason.length < 5) { this.error.set('Please write a reason (at least 5 characters).'); return; }
    let url = `${API_URL}/accounting`, body: Record<string, unknown> = { reason };
    if (m === 'void') {
      if (!this.target()) { this.error.set('Pick the entry you want to cancel.'); return; }
      url += `/transactions/${this.target()?.id}/void`;
    } else {
      const amount = Number(this.amount());
      if (!(amount >= 1)) { this.error.set('Enter an amount of at least ₱1.00.'); return; }
      if (amount > this.maxAmount()) { this.error.set(`The amount cannot be more than ${peso(this.maxAmount())}.`); return; }
      body['amount'] = amount;
      if (m === 'adjust') url += `/students/${this.sid()}/adjustments`;
      else { url += `/students/${this.sid()}/refunds`; body['payment_id'] = Number(this.paymentId()); body['method'] = this.method(); }
    }
    this.busy.set(true); this.error.set('');
    this.http.post(url, body).subscribe({
      next: () => {
        this.busy.set(false); this.cancel();
        this.saved.emit(m === 'void' ? 'Entry cancelled (voided). The balance was updated.' : m === 'adjust' ? 'Balance reduced (adjustment posted).' : 'Refund recorded. The balance went up.');
      },
      error: (e) => { this.busy.set(false); this.error.set(parseApiErrors(e).general); },
    });
  }
}