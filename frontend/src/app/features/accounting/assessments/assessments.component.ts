import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { parseApiErrors } from '../../../core/api-errors';
import { formatDate, peso } from '../../../core/format';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { AssessmentPage, AssessmentsService } from '../services/assessments.service';

const SEM = ['', '1st sem', '2nd sem', 'Summer'];
const STATUS: Record<string, [string, string]> = {
  active: ['Active', 'k-chip--ok'], completed: ['Completed', 'k-chip--info'], cancelled: ['Cancelled', 'k-chip--bad'],
};

@Component({
  selector: 'app-assessments',
  imports: [AppShell, RouterLink, Icon],
  templateUrl: './assessments.component.html',
  styleUrl: './assessments.component.scss',
})
export class Assessments {
  private api = inject(AssessmentsService);
  readonly peso = peso;
  readonly date = formatDate;
  readonly sem = (n: number) => SEM[n] ?? '';
  readonly status = (s: string): [string, string] => STATUS[s] ?? [s, ''];

  canAssess = signal(false);
  data = signal<AssessmentPage | null>(null);
  error = signal('');
  q = signal('');
  state = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.api.me().subscribe((m) => this.canAssess.set(m.can_assess));
    this.load();
  }

  v = (e: Event) => (e.target as HTMLInputElement).value;

  load(page = 1): void {
    this.error.set('');
    this.api.list(this.q(), this.state(), page).subscribe({
      next: (r) => this.data.set(r),
      error: (e) => this.error.set(parseApiErrors(e).general || 'Could not load assessments.'),
    });
  }
  typing(v: string): void { this.q.set(v); clearTimeout(this.timer); this.timer = setTimeout(() => this.load(), 300); }
  filter(s: string): void { this.state.set(s); this.load(); }
}