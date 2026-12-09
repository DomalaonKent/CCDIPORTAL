import { HttpClient } from '@angular/common/http';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';

interface Course { id: number; code: string }
interface Form { first_name: string; last_name: string; email: string; course_id: number; year_level: number; status: string }

const STATUS: [string, string][] = [['active', 'Active'], ['dropped', 'Dropped'], ['inactive', 'Inactive'], ['suspended', 'Suspended'], ['graduated', 'Graduated']];

/** sid = 0: bagong student. Kung may sid: edit, status, at cancel ng assessment. */
@Component({
  selector: 'app-student-form',
  imports: [Icon],
  template: `
    <button type="button" class="k-btn" [class.k-btn--primary]="!sid()" (click)="show()">
      <app-icon [name]="sid() ? 'pencil' : 'plus'" [size]="16" /> {{ sid() ? 'Edit student' : 'Add student' }}
    </button>

    @if (open() && f(); as x) {
      <div class="k-scrim" (click)="open.set(false)" aria-hidden="true"></div>
      <div class="k-drawer" role="dialog" aria-modal="true" aria-labelledby="sf-h">
        <header>
          <h2 id="sf-h">{{ sid() ? 'Edit student' : 'Add a student' }}</h2>
          <button type="button" class="k-iconbtn" (click)="open.set(false)" aria-label="Close"><app-icon name="x" [size]="18" /></button>
        </header>
        <div class="body">
          <div class="two">
            <div class="k-field"><label for="sf-fn">First name</label><input id="sf-fn" class="k-input" [value]="x.first_name" (input)="set('first_name', v($event))" /></div>
            <div class="k-field"><label for="sf-ln">Last name</label><input id="sf-ln" class="k-input" [value]="x.last_name" (input)="set('last_name', v($event))" /></div>
          </div>
          <div class="k-field"><label for="sf-em">Email</label><input id="sf-em" class="k-input" type="email" [value]="x.email" (input)="set('email', v($event))" /></div>
          <div class="two">
            <div class="k-field"><label for="sf-c">Course</label>
              <select id="sf-c" class="k-select" (change)="set('course_id', +v($event))">
                @for (k of courses(); track k.id) { <option [value]="k.id" [selected]="k.id === x.course_id">{{ k.code }}</option> }
              </select></div>
            <div class="k-field"><label for="sf-y">Year level</label><input id="sf-y" class="k-input" type="number" min="1" max="6" [value]="x.year_level" (input)="set('year_level', +v($event))" /></div>
          </div>
          @if (sid()) {
            <div class="k-field"><label for="sf-s">Status</label>
              <select id="sf-s" class="k-select" (change)="set('status', v($event))">
                @for (s of statuses; track s[0]) { <option [value]="s[0]" [selected]="s[0] === x.status">{{ s[1] }}</option> }
              </select></div>
            <div class="danger">
              <p><b>Made a mistake in the assessment?</b> Cancel it so you can create a new one.</p>
              @if (confirming()) {
                <button type="button" class="k-btn k-btn--sm k-btn--danger" (click)="cancel()">Yes, cancel the assessment</button>
                <button type="button" class="k-btn k-btn--sm" (click)="confirming.set(false)">Keep it</button>
              } @else { <button type="button" class="k-btn k-btn--sm k-btn--danger" (click)="confirming.set(true)">Cancel the assessment</button> }
            </div>
          }
          @if (err()) { <p class="k-err" role="alert">{{ err() }}</p> }
        </div>
        <footer>
          <button type="button" class="k-btn" (click)="open.set(false)">Close</button>
          <button type="button" class="k-btn k-btn--primary" (click)="save()">Save</button>
        </footer>
      </div>
    }

    @if (msg()) {
      <div class="k-toast" role="status" aria-live="polite">{{ msg() }} <button type="button" class="x" (click)="msg.set('')">Dismiss</button></div>
    }
  `,
  styles: `
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    @media (max-width: 520px) { .two { grid-template-columns: 1fr; } }
    .danger { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; padding: 1rem; border: 1px solid #f5c6c6; border-radius: .75rem; background: #fff7f7; font-size: .9375rem; }
    .danger p { flex: 1 1 100%; }
    .x { margin-left: .75rem; padding: 0; border: 0; background: none; color: #bcd0ff; font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
  `,
})
export class StudentForm implements OnInit {
  private http = inject(HttpClient);
  private base = `${API_URL}/accounting`;
  readonly statuses = STATUS;
  sid = input(0);
  saved = output<void>();
  open = signal(false);
  f = signal<Form | null>(null);
  courses = signal<Course[]>([]);
  msg = signal('');
  err = signal('');
  confirming = signal(false);

  ngOnInit(): void { this.http.get<Course[]>(`${this.base}/courses`).subscribe((r) => this.courses.set(r)); }

  v = (e: Event) => (e.target as HTMLInputElement).value;
  set<K extends keyof Form>(k: K, val: Form[K]): void { this.f.update((x) => ({ ...x!, [k]: val })); }
  private fail = (e: any) => this.err.set(parseApiErrors(e).general || 'Please check what you entered.');

  show(): void {
    this.open.set(true); this.err.set(''); this.msg.set(''); this.confirming.set(false);
    if (!this.sid()) { this.f.set({ first_name: '', last_name: '', email: '', course_id: this.courses()[0]?.id, year_level: 1, status: 'active' }); return; }
    this.http.get<Form>(`${this.base}/students/${this.sid()}/profile`).subscribe({ next: (r) => this.f.set(r), error: this.fail });
  }
  save(): void {
    const url = `${this.base}/students${this.sid() ? '/' + this.sid() : ''}`;
    this.http.request<any>(this.sid() ? 'PUT' : 'POST', url, { body: this.f() }).subscribe({
      next: (r) => {
        this.open.set(false);
        this.msg.set(r.password ? `Student added. Temporary password: ${r.password} (write it down now, it will not be shown again).` : 'Saved.');
        this.saved.emit();
      },
      error: this.fail,
    });
  }
  cancel(): void {
    this.http.post(`${this.base}/students/${this.sid()}/cancel-assessment`, {}).subscribe({
      next: () => { this.open.set(false); this.msg.set('Assessment cancelled. You can create a new one now.'); this.saved.emit(); },
      error: this.fail,
    });
  }
}