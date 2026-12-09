import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { peso } from '../../../core/format';
import { Quote, StudentRow, StudentsService } from '../services/students.service';

@Component({
  selector: 'app-create-assessment',
  imports: [AppShell, RouterLink],
  templateUrl: './create-assessment.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../shared/accounting.scss', './create-assessment.component.scss'],
})
export class CreateAssessment {
  private api = inject(StudentsService);
  readonly peso = peso;
  private router = inject(Router);
  private id = Number(inject(ActivatedRoute).snapshot.paramMap.get('id'));
  student = signal<StudentRow | null>(null);
  msg = signal('');
  busy = signal(false);

  constructor() {
    this.api.list().subscribe((r) => this.student.set(r.find((s) => s.id === this.id) ?? null));
  }

  private fail(e: { error?: { detail?: unknown } }) {
    this.busy.set(false);
    this.msg.set(typeof e.error?.detail === 'string' ? e.error.detail : 'Please check the values you entered.');
  }

  private done(msg: string) {
    this.router.navigate(['/accounting/students'], { state: { msg } });
  }

  quote = signal<Quote | null>(null);
  private body: object = {};

  preview(year: string, sem: string, level: string, lec: string, lab: string, nstp: string, disc: string, name: string) {
    this.body = { school_year: year, semester: +sem, year_level: +level, lec_units: +lec, lab_subjects: +lab,
      nstp_units: +nstp, discount_percent: +disc, discount_name: name || null };
    this.busy.set(true);
    this.msg.set('');
    this.api.assess(this.id, { ...this.body, preview: true }).subscribe({
      next: (q) => { this.busy.set(false); this.quote.set(q); }, error: (e) => this.fail(e) });
  }

  save() {
    this.busy.set(true);
    this.api.assess(this.id, this.body).subscribe({ next: () => this.done('Assessment saved.'), error: (e) => this.fail(e) });
  }
}
