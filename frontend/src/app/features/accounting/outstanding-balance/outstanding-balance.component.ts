import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { peso } from '../../../core/format';
import { Me, StudentRow, StudentsService } from '../services/students.service';

@Component({
  selector: 'app-outstanding-balance',
  imports: [AppShell, RouterLink],
  templateUrl: './outstanding-balance.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../shared/accounting.scss', './outstanding-balance.component.scss'],
})
export class OutstandingBalance {
  private api = inject(StudentsService);
  readonly peso = peso;
  me = signal<Me | null>(null);
  rows = signal<StudentRow[]>([]);
  q = signal('');
  page = signal(1);
  msg = signal(history.state?.msg ?? '');
  matches = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.rows().filter((r) => r.balance > 0 && `${r.name} ${r.student_number} ${r.course}`.toLowerCase().includes(q));
  });
  shown = computed(() => this.matches().slice((this.page() - 1) * 25, this.page() * 25));
  pages = computed(() => Math.max(1, Math.ceil(this.matches().length / 25)));
  total = computed(() => this.matches().reduce((sum, r) => sum + r.balance, 0));

  constructor() {
    this.api.me().subscribe((m) => this.me.set(m));
    this.api.list().subscribe({ next: (r) => this.rows.set(r), error: () => this.msg.set('Could not load students.') });
  }
}
