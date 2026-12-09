import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';

/** id = 0: bagong student. Kung may id: edit, drop, at cancel ng assessment. */
@Component({
  selector: 'app-student-form',
  styleUrls: ['../../../shared/styles/dash.scss', '../../../shared/styles/student.scss'],
  template: `
    @if (!open()) { <button class="btn" (click)="show()">{{ sid() ? 'I-edit ang student' : 'Magdagdag ng student' }}</button> }
    @else if (f(); as x) {
      <div class="card pad form-grid">
        <label class="field">First name<input #fn class="ui-input" [value]="x.first_name" (input)="x.first_name = fn.value" /></label>
        <label class="field">Last name<input #ln class="ui-input" [value]="x.last_name" (input)="x.last_name = ln.value" /></label>
        <label class="field">Email<input #em class="ui-input" type="email" [value]="x.email" (input)="x.email = em.value" /></label>
        <label class="field">Course<select #c class="ui-select" (change)="x.course_id = +c.value">
          @for (k of courses(); track k.id) { <option [value]="k.id" [selected]="k.id === x.course_id">{{ k.code }}</option> }
        </select></label>
        <label class="field">Year level<input #y class="ui-input" type="number" min="1" max="6" [value]="x.year_level" (input)="x.year_level = +y.value" /></label>
        @if (sid()) {
          <label class="field">Status<select #st class="ui-select" (change)="x.status = st.value">
            @for (s of ['active', 'dropped', 'inactive', 'suspended', 'graduated']; track s) { <option [value]="s" [selected]="s === x.status">{{ s }}</option> }
          </select></label>
        }
        <button class="btn primary" (click)="save()">I-save</button>
        <button class="btn" (click)="open.set(false)">Isara</button>
        @if (sid()) { <button class="btn outline-red full" (click)="cancel()">I-cancel ang assessment (para gawin ulit)</button> }
      </div>
    }
    @if (msg()) { <div class="alert blue"><div>{{ msg() }}</div></div> }
  `,
})
export class StudentForm implements OnInit {
  private http = inject(HttpClient);
  private base = `${API_URL}/accounting`;
  sid = input(0);
  saved = output<void>();
  open = signal(false);
  f = signal<any>(null);
  courses = signal<any[]>([]);
  msg = signal('');
  allowed = signal(false);

  ngOnInit(): void { this.http.get<any[]>(`${this.base}/courses`).subscribe((r) => this.courses.set(r)); }

  private fail = (e: any) => this.msg.set(parseApiErrors(e).general || 'Paki-check ang mga nilagay.');

  show(): void {
    this.open.set(true); this.msg.set('');
    if (!this.sid()) { this.f.set({ first_name: '', last_name: '', email: '', course_id: this.courses()[0]?.id, year_level: 1, status: 'active' }); return; }
    this.http.get(`${this.base}/students/${this.sid()}/profile`).subscribe({ next: (r) => this.f.set(r), error: this.fail });
  }
  save(): void {
    const url = `${this.base}/students${this.sid() ? '/' + this.sid() : ''}`;
    this.http.request<any>(this.sid() ? 'PUT' : 'POST', url, { body: this.f() }).subscribe({
      next: (r) => {
        this.open.set(false);
        this.msg.set(r.password ? `Naidagdag. Temporary password (isulat ngayon, isang beses lang lalabas): ${r.password}` : 'Na-save.');
        this.saved.emit();
      },
      error: this.fail,
    });
  }
  cancel(): void {
    if (!confirm('I-cancel ang active assessment ng student?')) return;
    this.http.post(`${this.base}/students/${this.sid()}/cancel-assessment`, {}).subscribe({
      next: () => { this.msg.set('Na-cancel. Puwede ka nang gumawa ulit ng assessment.'); this.saved.emit(); },
      error: this.fail,
    });
  }
}