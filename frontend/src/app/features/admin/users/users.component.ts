import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { formatDate } from '../../../core/format';

interface Row {
  id: number; email: string; role: 'administrator' | 'accounting' | 'student'; is_active: boolean; last_login_at: string | null;
  first_name: string | null; last_name: string | null; middle_name: string | null; detail: string | null;
}
interface Page { items: Row[]; total: number; page: number; pages: number; counts: Record<string, number>; positions: string[]; admin_types: string[] }
interface Form { id: number | null; role: 'accounting' | 'administrator'; email: string; first: string; last: string; middle: string; position: string; adminType: string }

const blank = (): Form => ({ id: null, role: 'accounting', email: '', first: '', last: '', middle: '', position: 'Cashier', adminType: 'manager' });
const STATUSES: [string, string][] = [['', 'All'], ['true', 'Active'], ['false', 'Deactivated']];

@Component({
  selector: 'app-admin-users',
  imports: [AppShell, Icon],
  template: `
    <app-shell>
      <div class="k-page">
        <div class="k-head">
          <div>
            <h1>Accounting Staff</h1>
            <p class="k-sub">Add or edit accounting staff, set their position, reset passwords, or deactivate accounts. Deactivated staff cannot sign in, and their history is kept.</p>
          </div>
          <button type="button" class="k-btn k-btn--primary" (click)="openNew()"><app-icon name="plus" [size]="16" /> Add accounting staff</button>
        </div>

        @if (msg()) { <p class="k-hint" role="status">{{ msg() }}</p> }

        <div class="bar">
          <div class="k-seg" role="group" aria-label="Filter by status">
            @for (r of statuses; track r[0]) {
              <button type="button" [attr.aria-pressed]="active() === r[0]" (click)="active.set(r[0]); load(1)">{{ r[1] }}</button>
            }
          </div>
          <input class="k-input" type="search" placeholder="Search name or email" aria-label="Search accounting staff" [value]="q()" (input)="q.set(v($event)); load(1)" />
        </div>

        @if (form(); as f) {
          <form class="k-box pane" (submit)="$event.preventDefault(); save()" aria-labelledby="uf-h">
            <h2 id="uf-h" class="k-h2">{{ f.id ? 'Edit accounting staff' : 'Add accounting staff' }}</h2>
            <div class="grid">
              <div class="k-field"><label for="u-f">First name</label><input id="u-f" class="k-input" [value]="f.first" (input)="patch({ first: v($event) })" /></div>
              <div class="k-field"><label for="u-m">Middle name (optional)</label><input id="u-m" class="k-input" [value]="f.middle" (input)="patch({ middle: v($event) })" /></div>
              <div class="k-field"><label for="u-l">Last name</label><input id="u-l" class="k-input" [value]="f.last" (input)="patch({ last: v($event) })" /></div>
              <div class="k-field"><label for="u-e">Email</label><input id="u-e" class="k-input" type="email" [value]="f.email" (input)="patch({ email: v($event) })" /></div>
              <div class="k-field">
                <label for="u-p">Position</label>
                <select id="u-p" class="k-select" (change)="patch({ position: v($event) })">
                  @for (p of data()?.positions ?? []; track p) { <option [value]="p" [selected]="f.position === p">{{ p }}</option> }
                </select>
                <small class="k-hint">Cashier records payments, refunds and voids. Accounting Staff posts adjustments, creates assessments and changes student status.</small>
              </div>
            </div>
            @if (!f.id) { <p class="k-hint">A temporary password is created and emailed. The user must change it on first sign-in.</p> }
            @if (error()) { <p class="err" role="alert">{{ error() }}</p> }
            <div class="btns">
              <button type="submit" class="k-btn k-btn--primary" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save' }}</button>
              <button type="button" class="k-btn" (click)="form.set(null)">Cancel</button>
            </div>
          </form>
        }

        @if (temp(); as t) {
          <section class="k-box pane" role="status" aria-labelledby="tp-h">
            <h2 id="tp-h" class="k-h2">Temporary password for {{ t.email }}</h2>
            <p class="k-hint">Shown only once. It was also emailed. The user must change it on first sign-in.</p>
            <p class="pw"><code>{{ t.password }}</code>
              <button type="button" class="k-btn k-btn--sm" (click)="copy(t.password)"><app-icon name="copy" [size]="14" /> {{ copied() ? 'Copied' : 'Copy' }}</button>
              <button type="button" class="k-btn k-btn--sm" (click)="temp.set(null)">Done</button></p>
          </section>
        }

        @if (loading()) { <p class="k-empty">Loading…</p> }
        @else if (!data()?.items?.length) { <p class="k-empty">No accounting staff found.</p> }
        @else {
          <ul class="k-rows">
            @for (u of data()!.items; track u.id) {
              <li class="k-row">
                <div class="who">
                  <b>{{ u.last_name }}, {{ u.first_name }}</b>
                  <small>{{ u.email }}</small>
                </div>
                <div class="tags">
                  <span class="k-tag">{{ u.detail || 'Accounting' }}</span>
                  <span class="k-chip" [class.k-chip--ok]="u.is_active" [class.k-chip--bad]="!u.is_active">{{ u.is_active ? 'Active' : 'Deactivated' }}</span>
                </div>
                <small class="login">{{ u.last_login_at ? 'Last sign-in ' + date(u.last_login_at) : 'Never signed in' }}</small>
                <div class="btns">
                  <button type="button" class="k-btn k-btn--sm" (click)="openEdit(u)" [attr.aria-label]="'Edit ' + u.first_name + ' ' + u.last_name">Edit</button>
                  <button type="button" class="k-btn k-btn--sm" (click)="reset(u)" [attr.aria-label]="'Reset password of ' + u.first_name + ' ' + u.last_name"><app-icon name="key" [size]="14" /> Reset password</button>
                  <button type="button" class="k-btn k-btn--sm" (click)="toggle(u)" [attr.aria-label]="(u.is_active ? 'Deactivate ' : 'Reactivate ') + u.first_name + ' ' + u.last_name">{{ u.is_active ? 'Deactivate' : 'Reactivate' }}</button>
                </div>
              </li>
            }
          </ul>
          @if (data()!.pages > 1) {
            <div class="btns pager">
              <button type="button" class="k-btn k-btn--sm" [disabled]="data()!.page <= 1" (click)="load(data()!.page - 1)">Previous</button>
              <span>Page {{ data()!.page }} of {{ data()!.pages }}</span>
              <button type="button" class="k-btn k-btn--sm" [disabled]="data()!.page >= data()!.pages" (click)="load(data()!.page + 1)">Next</button>
            </div>
          }
        }
      </div>
    </app-shell>
  `,
  styles: `
    .bar { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; justify-content: space-between; margin-bottom: 1rem; }
    .bar .k-input { max-width: 20rem; }
    .pane { padding: 1.25rem 1.5rem; display: flex; flex-direction: column; gap: 1rem; margin-bottom: 1rem; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 1rem; }
    .btns { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
    .err { color: var(--bad); }
    .who { display: flex; flex-direction: column; min-width: 12rem; flex: 1; }
    .who small, .login { color: var(--muted-foreground); }
    .tags { display: flex; gap: .5rem; flex-wrap: wrap; align-items: center; }
    .k-row { flex-wrap: wrap; gap: .75rem 1.25rem; align-items: center; }
    .pw { display: flex; flex-wrap: wrap; gap: .75rem; align-items: center; }
    .pw code { font-size: 1.125rem; padding: .25rem .625rem; background: var(--brand-soft); border-radius: .5rem; }
    .pager { justify-content: center; margin-top: 1rem; }
  `,
})
export class AdminUsers {
  private http = inject(HttpClient);
  private base = `${API_URL}/admin/users`;
  readonly statuses = STATUSES;
  readonly date = formatDate;
  readonly v = (e: Event) => (e.target as HTMLInputElement).value;

  data = signal<Page | null>(null);
  loading = signal(true);
  q = signal('');
  active = signal('');
  form = signal<Form | null>(null);
  busy = signal(false);
  error = signal('');
  msg = signal('');
  temp = signal<{ email: string; password: string } | null>(null);
  copied = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() { this.load(1); }

  load(page: number): void {
    // Maliit na debounce para hindi mag-request sa bawat letra.
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.loading.set(true);
      const params: Record<string, string | number> = { page };
      if (this.q().trim()) params['q'] = this.q().trim();
      params['role'] = 'accounting'; // accounting staff lang ang hawak ng admin
      if (this.active()) params['active'] = this.active();
      this.http.get<Page>(this.base, { params }).subscribe({
        next: (d) => { this.data.set(d); this.loading.set(false); },
        error: (e) => { this.loading.set(false); this.msg.set(parseApiErrors(e).general); },
      });
    }, 200);
  }

  patch(p: Partial<Form>): void { this.form.update((f) => (f ? { ...f, ...p } : f)); }
  openNew(): void { this.error.set(''); this.form.set(blank()); }
  openEdit(u: Row): void {
    this.error.set('');
    this.form.set({
      id: u.id, role: 'accounting', email: u.email, first: u.first_name ?? '', last: u.last_name ?? '',
      middle: u.middle_name ?? '', position: u.detail ?? 'Cashier', adminType: 'manager',
    });
  }

  save(): void {
    const f = this.form();
    if (!f || this.busy()) return;
    if (!f.first.trim() || !f.last.trim() || !f.email.trim()) { this.error.set('Enter the first name, last name and email.'); return; }
    const body = {
      email: f.email.trim(), first_name: f.first.trim(), last_name: f.last.trim(), middle_name: f.middle.trim() || null, role: 'accounting',
      position: f.position,
    };
    this.busy.set(true); this.error.set('');
    const req = f.id ? this.http.put<unknown>(`${this.base}/${f.id}`, body) : this.http.post<{ password: string }>(this.base, body);
    req.subscribe({
      next: (r) => {
        this.busy.set(false); this.form.set(null);
        if (!f.id) this.temp.set({ email: body.email, password: (r as { password: string }).password });
        this.msg.set(f.id ? 'Accounting staff updated.' : 'Accounting staff account created.');
        this.load(this.data()?.page ?? 1);
      },
      error: (e) => { this.busy.set(false); this.error.set(parseApiErrors(e).general); },
    });
  }

  toggle(u: Row): void {
    this.http.post(`${this.base}/${u.id}/active`, { is_active: !u.is_active }).subscribe({
      next: () => { this.msg.set(u.is_active ? 'Account deactivated.' : 'Account reactivated.'); this.load(this.data()?.page ?? 1); },
      error: (e) => this.msg.set(parseApiErrors(e).general),
    });
  }

  reset(u: Row): void {
    this.http.post<{ password: string; email: string }>(`${this.base}/${u.id}/reset-password`, {}).subscribe({
      next: (r) => { this.copied.set(false); this.temp.set({ email: r.email, password: r.password }); this.msg.set('Password reset.'); },
      error: (e) => this.msg.set(parseApiErrors(e).general),
    });
  }

  copy(text: string): void {
    navigator.clipboard?.writeText(text).then(() => this.copied.set(true), () => this.copied.set(false));
  }
}