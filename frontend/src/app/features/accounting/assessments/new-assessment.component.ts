import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { parseApiErrors } from '../../../core/api-errors';
import { peso } from '../../../core/format';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { AssessmentOptions, AssessmentsService, CurriculumSubject, Quote, StudentHit } from '../services/assessments.service';

interface Scholarship { key: string; label: string; note: string; pct: number | null; name: string }

/** Same scholarship / discount types as the old system. The percentage can still be overridden. */
const SCHOLARSHIPS: Scholarship[] = [
  { key: 'none', label: 'No Discount', note: 'Full tuition applies', pct: 0, name: '' },
  { key: 'ched-full', label: 'CHED Full Scholar', note: '100% off tuition', pct: 100, name: 'CHED Full Scholar' },
  { key: 'ched-half', label: 'CHED Half Scholar', note: '50% off tuition', pct: 50, name: 'CHED Half Scholar' },
  { key: 'ched-partial', label: 'CHED Partial Scholar', note: '25% off tuition', pct: 25, name: 'CHED Partial Scholar' },
  { key: 'ccdi-grant', label: 'CCDI Institutional Grant', note: '100% off tuition', pct: 100, name: 'CCDI Institutional Grant' },
  { key: 'academic', label: 'Academic Excellence Award', note: '50% off tuition', pct: 50, name: 'Academic Excellence Award' },
  { key: 'faculty', label: 'Faculty / Staff Dependent', note: '100% off tuition', pct: 100, name: 'Faculty / Staff Dependent' },
  { key: 'sibling', label: 'Sibling Discount', note: '10% off tuition', pct: 10, name: 'Sibling Discount' },
  { key: 'custom', label: 'Other / Custom', note: 'Enter custom %', pct: null, name: '' },
];

const defaultSchoolYear = () => { const d = new Date(); const y = d.getFullYear(); return d.getMonth() >= 5 ? `${y}-${y + 1}` : `${y - 1}-${y}`; };

@Component({
  selector: 'app-new-assessment',
  imports: [AppShell, RouterLink, Icon],
  templateUrl: './new-assessment.component.html',
  styleUrl: './new-assessment.component.scss',
})
export class NewAssessment {
  private api = inject(AssessmentsService);
  private router = inject(Router);
  readonly peso = peso;
  readonly scholarships = SCHOLARSHIPS;
  readonly years = [1, 2, 3, 4];

  canAssess = signal<boolean | null>(null);
  options = signal<AssessmentOptions | null>(null);

  // 1. student
  hits = signal<StudentHit[]>([]);
  searched = signal(false);
  student = signal<StudentHit | null>(null);
  // 2. term
  sy = signal(defaultSchoolYear());
  sem = signal(1);
  year = signal(1);
  // 3. subjects
  subjects = signal<CurriculumSubject[]>([]);
  picked = signal<Set<number>>(new Set());
  loadingSubjects = signal(false);
  // 4. discount
  scholarship = signal('none');
  customName = signal('');
  pct = signal(0);
  // result
  quote = signal<Quote | null>(null);
  msg = signal('');
  busy = signal(false);

  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private quoteTimer: ReturnType<typeof setTimeout> | undefined;
  private seq = 0;

  validSy = computed(() => /^\d{4}-\d{4}$/.test(this.sy()));
  discountName = computed(() => {
    const k = this.scholarship();
    if (k === 'none') return '';
    if (k === 'custom') return this.customName().trim();
    return SCHOLARSHIPS.find((s) => s.key === k)?.name ?? '';
  });
  /** Display only. Billing is always computed by the backend. */
  sel = computed(() => {
    const p = this.picked();
    const chosen = this.subjects().filter((s) => p.has(s.id));
    return {
      count: chosen.length,
      lec: chosen.filter((s) => !s.is_nstp).reduce((a, s) => a + s.lec_units, 0),
      nstp: chosen.filter((s) => s.is_nstp).reduce((a, s) => a + s.lec_units, 0),
      labs: chosen.filter((s) => !s.is_nstp && s.lab_units > 0).length,
    };
  });
  owes = computed(() => (this.student()?.balance ?? 0) > 0);
  canCreate = computed(() => !!this.student() && !this.owes() && !!this.quote() && !this.busy());

  constructor() {
    this.api.me().subscribe((m) => this.canAssess.set(m.can_assess));
    this.api.options().subscribe({ next: (o) => this.options.set(o), error: this.fail });
    const id = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('student'));
    if (id) this.api.student(id).subscribe({ next: (r) => this.choose(r.student), error: this.fail });
  }

  private fail = (e: unknown) => { this.busy.set(false); this.msg.set(parseApiErrors(e as never).general || 'Please check what you entered.'); };
  v = (e: Event) => (e.target as HTMLInputElement).value;

  // ---- student
  typing(q: string): void {
    clearTimeout(this.searchTimer);
    if (q.trim().length < 2) { this.hits.set([]); this.searched.set(false); return; }
    this.searchTimer = setTimeout(() => this.api.searchStudents(q).subscribe({
      next: (r) => { this.hits.set(r); this.searched.set(true); }, error: this.fail }), 250);
  }
  choose(s: StudentHit): void {
    this.student.set(s); this.hits.set([]); this.searched.set(false); this.msg.set('');
    this.year.set(Math.min(Math.max(s.year_level ?? 1, 1), 4));
    this.loadSubjects();
  }
  clear(): void { this.student.set(null); this.subjects.set([]); this.picked.set(new Set()); this.quote.set(null); this.msg.set(''); }

  // ---- term & subjects
  setTerm(kind: 'sy' | 'sem' | 'year', value: string): void {
    if (kind === 'sy') { this.sy.set(value.trim()); this.refresh(); return; }
    (kind === 'sem' ? this.sem : this.year).set(+value);
    this.loadSubjects();
  }
  loadSubjects(): void {
    const s = this.student();
    this.subjects.set([]); this.picked.set(new Set()); this.quote.set(null);
    if (!s) return;
    if (!s.course_id) { this.msg.set('This student has no course assigned yet. Edit the student first.'); return; }
    this.loadingSubjects.set(true);
    this.api.curriculum(s.course_id, this.year(), this.sem()).subscribe({
      next: (r) => { this.loadingSubjects.set(false); this.subjects.set(r); this.picked.set(new Set(r.map((x) => x.id))); this.refresh(); },
      error: (e) => { this.loadingSubjects.set(false); this.fail(e); },
    });
  }
  toggle(id: number): void {
    this.picked.update((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
    this.refresh();
  }
  toggleAll(): void {
    const all = this.picked().size === this.subjects().length;
    this.picked.set(all ? new Set() : new Set(this.subjects().map((x) => x.id)));
    this.refresh();
  }

  // ---- discount
  pickScholarship(key: string): void {
    this.scholarship.set(key);
    const p = SCHOLARSHIPS.find((x) => x.key === key)?.pct;
    if (p !== null && p !== undefined) this.pct.set(p);
    this.refresh();
  }
  setPct(v: string): void { this.pct.set(Math.min(100, Math.max(0, Number(v) || 0))); this.refresh(); }
  setCustomName(v: string): void { this.customName.set(v); }

  // ---- computation (always by the backend: one source of truth)
  private body(save: boolean) {
    return { school_year: this.sy(), semester: this.sem(), year_level: this.year(), subject_ids: [...this.picked()],
      discount_percent: this.pct(), discount_name: this.discountName(), save };
  }
  refresh(): void {
    clearTimeout(this.quoteTimer);
    const s = this.student();
    if (!s || !this.picked().size || !this.validSy()) { this.quote.set(null); return; }
    this.quoteTimer = setTimeout(() => {
      const n = ++this.seq;
      this.api.assess(s.id, this.body(false)).subscribe({
        next: (q) => { if (n === this.seq) { this.quote.set(q); this.msg.set(''); } },
        error: this.fail,
      });
    }, 250);
  }

  create(): void {
    const s = this.student(); const q = this.quote();
    if (!s || !q || !this.canCreate()) return;
    if (!confirm(`Create this assessment for ${s.name}? Their balance will become ${peso(q.total)}.`)) return;
    this.busy.set(true); this.msg.set('');
    this.api.assess(s.id, this.body(true)).subscribe({
      next: () => this.router.navigate(['/accounting/students', s.id]),
      error: this.fail,
    });
  }
}