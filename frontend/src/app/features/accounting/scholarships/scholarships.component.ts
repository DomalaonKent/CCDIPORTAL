import { Component, inject, signal } from '@angular/core';
import { parseApiErrors } from '../../../core/api-errors';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { PdfButton } from '../../../shared/components/pdf-button.component';
import { AssessmentsService, Scholarship } from '../services/assessments.service';

interface Draft { id?: number; name: string; sponsor: string; discount_percent: number; requirements: string }
const EMPTY: Draft = { name: '', sponsor: '', discount_percent: 0, requirements: '' };

/** Setup > Scholarships: dito galing ang mga scholarship na pinipili sa New Assessment. */
@Component({
  selector: 'app-scholarships',
  imports: [AppShell, PdfButton],
  styleUrl: './scholarships.component.scss',
  template: `
<app-shell>
  <div class="k-page">
    <div class="k-head">
      <div>
        <h1>Scholarships</h1>
        <p class="k-sub">The tuition fee discount of each scholarship. Assessments keep the percentage that applied when they were created.</p>
      </div>
      <app-pdf path="scholars" label="Scholarship report PDF" />
    </div>

    @if (msg()) { <p class="k-err" role="alert">{{ msg() }}</p> }

    @if (canEdit()) {
      <section class="k-box pane" aria-labelledby="sf-h">
        <h2 id="sf-h" class="k-h2">{{ draft().id ? 'Edit scholarship' : 'Add a scholarship' }}</h2>
        <div class="form">
          <div class="k-field"><label for="s-n">Name</label><input id="s-n" class="k-input" [value]="draft().name" (input)="set('name', v($event))" /></div>
          <div class="k-field"><label for="s-s">Sponsor</label><input id="s-s" class="k-input" [value]="draft().sponsor" (input)="set('sponsor', v($event))" placeholder="e.g. CHED, LGU, CCDI" /></div>
          <div class="k-field"><label for="s-p">Discount on tuition (%)</label><input id="s-p" class="k-input" type="number" min="0" max="100" step="0.5" [value]="draft().discount_percent" (input)="set('discount_percent', +v($event))" /></div>
          <div class="k-field wide"><label for="s-r">Requirements</label><input id="s-r" class="k-input" [value]="draft().requirements" (input)="set('requirements', v($event))" placeholder="Documents the student must submit" /></div>
        </div>
        <div class="acts">
          @if (draft().id) { <button type="button" class="k-btn" (click)="draft.set(empty())">Cancel</button> }
          <button type="button" class="k-btn k-btn--primary" [disabled]="busy()" (click)="save()">{{ draft().id ? 'Save changes' : 'Add scholarship' }}</button>
        </div>
      </section>
    }

    <section class="k-box pane" aria-labelledby="sl-h">
      <h2 id="sl-h" class="k-h2">All scholarships</h2>
      <div class="scroll">
        <table class="tbl">
          <thead><tr><th>Name</th><th>Sponsor</th><th class="r">Discount</th><th>Requirements</th><th class="r">Active scholars</th><th>Status</th>@if (canEdit()) { <th><span class="sr">Actions</span></th> }</tr></thead>
          <tbody>
            @for (s of rows(); track s.id) {
              <tr [class.off]="!s.is_active">
                <td><b>{{ s.name }}</b></td><td>{{ s.sponsor || '-' }}</td><td class="r">{{ s.discount_percent }}%</td>
                <td class="req">{{ s.requirements || '-' }}</td><td class="r">{{ s.scholars }}</td>
                <td>{{ s.is_active ? 'Active' : 'Inactive' }}</td>
                @if (canEdit()) {
                  <td class="row-acts">
                    <button type="button" class="k-btn k-btn--sm" (click)="edit(s)">Edit</button>
                    <button type="button" class="k-btn k-btn--sm" (click)="toggle(s)">{{ s.is_active ? 'Deactivate' : 'Activate' }}</button>
                  </td>
                }
              </tr>
            } @empty { <tr><td colspan="7">No scholarships yet.</td></tr> }
          </tbody>
        </table>
      </div>
    </section>
  </div>
</app-shell>`,
})
export class Scholarships {
  private api = inject(AssessmentsService);
  rows = signal<Scholarship[]>([]);
  draft = signal<Draft>({ ...EMPTY });
  canEdit = signal(false);
  busy = signal(false);
  msg = signal('');
  empty = () => ({ ...EMPTY });
  v = (e: Event) => (e.target as HTMLInputElement).value;

  constructor() {
    this.api.me().subscribe((m) => this.canEdit.set(m.can_assess));
    this.load();
  }
  load(): void { this.api.scholarships(true).subscribe({ next: (r) => this.rows.set(r), error: (e) => this.msg.set(parseApiErrors(e).general) }); }
  set<K extends keyof Draft>(k: K, val: Draft[K]): void { this.draft.update((d) => ({ ...d, [k]: val })); }
  edit(s: Scholarship): void {
    this.draft.set({ id: s.id, name: s.name, sponsor: s.sponsor ?? '', discount_percent: s.discount_percent, requirements: s.requirements ?? '' });
  }
  save(): void {
    const { id, ...body } = this.draft();
    if (body.name.trim().length < 2) { this.msg.set('Enter the scholarship name.'); return; }
    if (!(body.discount_percent >= 0 && body.discount_percent <= 100)) { this.msg.set('The discount must be from 0 to 100%.'); return; }
    this.busy.set(true); this.msg.set('');
    this.api.saveScholarship(body, id).subscribe({
      next: () => { this.busy.set(false); this.draft.set(this.empty()); this.load(); },
      error: (e) => { this.busy.set(false); this.msg.set(parseApiErrors(e).general || 'Please check what you entered.'); },
    });
  }
  toggle(s: Scholarship): void {
    this.api.setScholarshipActive(s.id, !s.is_active).subscribe({ next: () => this.load(), error: (e) => this.msg.set(parseApiErrors(e).general) });
  }
}