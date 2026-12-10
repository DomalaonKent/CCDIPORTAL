import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';

interface Subject {
  id: number; course_id: number; course_code: string; course_name: string; code: string; name: string;
  lec_units: number; lab_units: number; year_level: number; semester: number; is_nstp: boolean; is_active: boolean;
}
interface Course { id: number; code: string; name: string }
interface Form { id: number | null; course_id: number; code: string; name: string; lec_units: string; lab_units: string; year_level: string; semester: string; is_nstp: boolean }

const SEM = ['', '1st semester', '2nd semester', 'Summer'];
const YEAR = ['', '1st year', '2nd year', '3rd year', '4th year', '5th year', '6th year'];

@Component({
  selector: 'app-subjects',
  imports: [AppShell, Icon],
  templateUrl: './subjects.component.html',
  styleUrl: './subjects.component.scss',
  host: { '(document:keydown.escape)': 'close()' },
})
export class Subjects {
  private http = inject(HttpClient);
  private base = `${API_URL}/accounting`;
  readonly sem = (n: number) => SEM[n] ?? '';
  readonly yr = (n: number) => YEAR[n] ?? '';

  canEdit = signal(false);
  courses = signal<Course[]>([]);
  items = signal<Subject[] | null>(null);
  error = signal('');
  course = signal('');
  year = signal('');
  semester = signal('');
  q = signal('');
  archived = signal(false);
  drawer = signal(false);
  form = signal<Form>(this.blank());
  formError = signal('');
  saving = signal(false);
  toast = signal<{ msg: string; ok: boolean } | null>(null);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private search: ReturnType<typeof setTimeout> | undefined;

  count = computed(() => this.items()?.length ?? 0);

  constructor() {
    const p = inject(ActivatedRoute).snapshot.queryParamMap;
    this.course.set(p.get('course') ?? ''); this.year.set(p.get('year') ?? ''); this.semester.set(p.get('sem') ?? '');
    this.http.get<{ can_assess: boolean }>(`${this.base}/me`).subscribe({ next: (r) => this.canEdit.set(r.can_assess), error: () => undefined });
    this.http.get<Course[]>(`${this.base}/courses`).subscribe({ next: (c) => this.courses.set(c), error: () => undefined });
    this.load();
  }

  private blank(): Form { return { id: null, course_id: 0, code: '', name: '', lec_units: '3', lab_units: '0', year_level: '1', semester: '1', is_nstp: false }; }
  v = (e: Event) => (e.target as HTMLInputElement).value;

  load(): void {
    this.http.get<Subject[]>(`${this.base}/subjects`, { params: { course_id: this.course(), year_level: this.year(), semester: this.semester(), q: this.q(), archived: this.archived() } }).subscribe({
      next: (r) => { this.items.set(r); this.error.set(''); },
      error: (e) => this.error.set(parseApiErrors(e).general),
    });
  }
  setFilter(sig: { set: (v: string) => void }, v: string): void { sig.set(v); this.load(); }
  typing(v: string): void { this.q.set(v); clearTimeout(this.search); this.search = setTimeout(() => this.load(), 300); }
  reset(): void { this.course.set(''); this.year.set(''); this.semester.set(''); this.q.set(''); this.load(); }
  toggleArchived(): void { this.archived.update((a) => !a); this.load(); }

  openNew(): void {
    this.form.set({ ...this.blank(), course_id: +this.course() || this.courses()[0]?.id || 0, year_level: this.year() || '1', semester: this.semester() || '1' });
    this.formError.set(''); this.drawer.set(true);
  }
  openEdit(s: Subject): void {
    this.form.set({ id: s.id, course_id: s.course_id, code: s.code, name: s.name, lec_units: String(s.lec_units), lab_units: String(s.lab_units),
      year_level: String(s.year_level), semester: String(s.semester), is_nstp: s.is_nstp });
    this.formError.set(''); this.drawer.set(true);
  }
  close(): void { this.drawer.set(false); this.saving.set(false); }
  set<K extends keyof Form>(k: K, val: Form[K]): void { this.form.update((f) => ({ ...f, [k]: val }) as Form); }

  save(): void {
    const f = this.form();
    if (f.code.trim().length < 2) { this.formError.set('Enter the subject code.'); return; }
    if (f.name.trim().length < 2) { this.formError.set('Enter the subject name.'); return; }
    if (!f.course_id) { this.formError.set('Choose a course.'); return; }
    this.formError.set(''); this.saving.set(true);
    const body = { course_id: f.course_id, code: f.code.trim(), name: f.name.trim(), lec_units: +f.lec_units || 0, lab_units: +f.lab_units || 0,
      year_level: +f.year_level, semester: +f.semester, is_nstp: f.is_nstp, is_active: true };
    const req = f.id ? this.http.put(`${this.base}/subjects/${f.id}`, body) : this.http.post(`${this.base}/subjects`, body);
    req.subscribe({
      next: () => { this.saving.set(false); this.drawer.set(false); this.load(); this.say(f.id ? 'Subject updated.' : 'Subject added.', true); },
      error: (e) => { this.saving.set(false); this.formError.set(parseApiErrors(e).general || 'Please check what you entered.'); },
    });
  }

  setActive(s: Subject, active: boolean): void {
    this.http.post(`${this.base}/subjects/${s.id}/active`, { active }).subscribe({
      next: () => { this.load(); this.say(active ? 'Subject restored.' : 'Subject archived. Old records are not affected.', true); },
      error: (e) => this.say(parseApiErrors(e).general, false),
    });
  }

  private say(msg: string, ok: boolean): void {
    this.toast.set({ msg, ok }); clearTimeout(this.timer); this.timer = setTimeout(() => this.toast.set(null), 3500);
  }
}