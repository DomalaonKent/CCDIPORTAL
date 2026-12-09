import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { AppShell } from '../../../shared/components/app-shell/app-shell.component';
import { Icon } from '../../../shared/components/icon/icon.component';
import { parseApiErrors } from '../../../core/api-errors';
import { API_URL } from '../../../core/config';
import { peso } from '../../../core/format';

interface Fee { id: number; name: string; category: string; amount: number }
type Group = 'rates' | 'misc' | 'schedule';

const GROUPS: Record<Group, { title: string; hint: string }> = {
  rates: { title: 'Billing rates', hint: 'Tuition per unit, laboratory fee per subject, and the entrepreneurship fee.' },
  misc: { title: 'Miscellaneous fees', hint: 'Charged once per semester, collected upon registration.' },
  schedule: { title: 'Payment schedule', hint: 'How the tuition is split across the exam periods.' },
};

@Component({
  selector: 'app-fee-settings',
  imports: [AppShell, Icon],
  templateUrl: './fee-settings.component.html',
  styleUrl: './fee-settings.component.scss',
})
export class FeeSettings {
  private http = inject(HttpClient);
  readonly peso = peso;
  readonly groups = GROUPS;
  readonly order: Group[] = ['rates', 'misc', 'schedule'];

  fees = signal<Fee[] | null>(null);
  canEdit = signal(false);
  loadError = signal('');
  editing = signal<Group | null>(null);
  draft = signal<Record<number, number>>({});
  saving = signal(false);
  msg = signal<{ text: string; ok: boolean } | null>(null);
  removeId = signal<number | null>(null);
  adding = signal(false);
  newName = signal('');
  newAmount = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  private inGroup(g: Group, f: Fee): boolean {
    return g === 'rates' ? f.category === 'rate' : g === 'schedule' ? f.category === 'term' : f.category === 'miscellaneous' || f.category === 'other';
  }
  items = (g: Group) => (this.fees() ?? []).filter((f) => this.inGroup(g, f));
  miscTotal = computed(() => this.items('misc').reduce((s, f) => s + f.amount, 0));

  /** Ang "Upon Registration" ay misc fees mismo, kaya Prelim hanggang Final lang ang binibilang sa 100%. */
  isPercent = (f: Fee) => f.category === 'term';
  isFirstTerm = (f: Fee, g: Group) => g === 'schedule' && f.id === this.items('schedule')[0]?.id;
  shownValue = (f: Fee) => (this.editing() && f.id in this.draft() ? this.draft()[f.id] : f.amount);
  schedulePct = computed(() => {
    const t = this.items('schedule').slice(1);
    return t.reduce((s, f) => s + (this.editing() === 'schedule' && f.id in this.draft() ? this.draft()[f.id] : f.amount), 0);
  });

  constructor() {
    this.http.get<{ can_assess: boolean }>(`${API_URL}/accounting/me`).subscribe({ next: (r) => this.canEdit.set(r.can_assess), error: () => undefined });
    this.load();
  }

  load(): void {
    this.http.get<Fee[]>(`${API_URL}/accounting/fees`).subscribe({
      next: (r) => { this.fees.set(r); this.loadError.set(''); },
      error: (e) => this.loadError.set(parseApiErrors(e).general),
    });
  }

  v = (e: Event) => (e.target as HTMLInputElement).value;

  edit(g: Group): void {
    this.cancel();
    this.draft.set(Object.fromEntries(this.items(g).map((f) => [f.id, f.amount])));
    this.editing.set(g);
  }
  cancel(): void { this.editing.set(null); this.draft.set({}); this.removeId.set(null); this.adding.set(false); }
  setDraft(id: number, raw: string): void {
    const n = Number(raw);
    this.draft.update((d) => ({ ...d, [id]: Number.isFinite(n) && n >= 0 ? n : 0 }));
  }

  save(g: Group): void {
    if (g === 'schedule' && Math.abs(this.schedulePct() - 100) > 0.001) {
      this.say(`Prelim to Final must add up to 100%. It is ${this.schedulePct()}% now.`, false);
      return;
    }
    const d = this.draft();
    const body = this.items(g).filter((f) => d[f.id] !== f.amount).map((f) => ({ id: f.id, amount: d[f.id] }));
    if (!body.length) { this.cancel(); return; }
    this.saving.set(true);
    this.http.put(`${API_URL}/accounting/fees`, body).subscribe({
      next: () => { this.saving.set(false); this.cancel(); this.load(); this.say('Changes saved. They apply to new assessments only.', true); },
      error: (e) => { this.saving.set(false); this.say(parseApiErrors(e).general, false); },
    });
  }

  addFee(): void {
    const name = this.newName().trim(), amount = Number(this.newAmount());
    if (name.length < 2 || !this.newAmount() || !(amount >= 0)) { this.say('Enter a fee name and an amount.', false); return; }
    this.http.post(`${API_URL}/accounting/fees`, { name, amount }).subscribe({
      next: () => { this.newName.set(''); this.newAmount.set(''); this.adding.set(false); this.load(); this.say('Fee added.', true); },
      error: (e) => this.say(parseApiErrors(e).general, false),
    });
  }

  remove(f: Fee): void {
    this.http.delete(`${API_URL}/accounting/fees/${f.id}`).subscribe({
      next: () => { this.removeId.set(null); this.load(); this.say('Fee removed.', true); },
      error: (e) => this.say(parseApiErrors(e).general, false),
    });
  }

  private say(text: string, ok: boolean): void {
    this.msg.set({ text, ok });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.msg.set(null), 4000);
  }
}