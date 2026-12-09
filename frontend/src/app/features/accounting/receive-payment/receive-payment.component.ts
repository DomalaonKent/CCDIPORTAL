import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { peso } from '../../../core/format';
import { StudentRow, StudentsService } from '../services/students.service';

@Component({
  selector: 'app-receive-payment',
  imports: [AppShell, RouterLink],
  templateUrl: './receive-payment.component.html',
  styleUrls: ['../../../shared/styles/dash.scss', '../shared/accounting.scss', './receive-payment.component.scss'],
})
export class ReceivePayment {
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

  pay(value: string) {
    if (!(+value > 0) || !confirm(`Receive ${peso(+value)} cash?`)) return;
    this.busy.set(true);
    this.api.cash(this.id, +value).subscribe({ next: () => this.done(`Received ${peso(+value)}.`), error: (e) => this.fail(e) });
  }
}
