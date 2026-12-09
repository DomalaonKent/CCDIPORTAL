import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { API_URL } from '../../core/config';

/** <app-pdf path="report?start=..." label="..." /> : isang click, download agad. */
@Component({
  selector: 'app-pdf',
  template: `<button type="button" class="b" [disabled]="busy()" (click)="get($event)">{{ busy() ? 'Ginagawa…' : label() }}</button>`,
  styles: `.b { border: 1px solid #fecaca; background: #fff; color: #b91c1c; border-radius: .5rem; padding: .375rem .75rem; font: inherit; font-size: .8125rem; font-weight: 600; cursor: pointer; }`,
})
export class PdfButton {
  private http = inject(HttpClient);
  path = input.required<string>();
  label = input('Download PDF');
  busy = signal(false);

  get(event: Event): void {
    event.stopPropagation();
    this.busy.set(true);
    this.http.get(`${API_URL}/pdf/${this.path()}`, { responseType: 'blob', observe: 'response' }).subscribe({
      next: (r) => {
        this.busy.set(false);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(r.body!);
        a.download = this.path().split('?')[0].replaceAll('/', '_') + '.pdf';
        a.click();
        URL.revokeObjectURL(a.href);
      },
      error: async (e) => {
        this.busy.set(false);
        let msg = 'Hindi ma-download ang PDF.';
        try { msg = JSON.parse(await e.error.text()).detail || msg; } catch { /* default */ }
        alert(msg);
      },
    });
  }
}