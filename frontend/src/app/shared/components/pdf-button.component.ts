import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { API_URL } from '../../core/config';

/** <app-pdf path="report?start=..." label="..." /> : isang click, download agad. */
@Component({
  selector: 'app-pdf',
  template: `<button type="button" class="b" [disabled]="busy()" (click)="get($event)">{{ busy() ? 'Preparing…' : label() }}</button>`,
  styles: `.b { display: inline-flex; align-items: center; min-height: 2.5rem; padding: .5rem 1rem; border: 1px solid #e3e8f1; background: #fff; color: #14213d; border-radius: .625rem; font: inherit; font-size: .9375rem; font-weight: 600; cursor: pointer; white-space: nowrap; } .b:hover { background: #f4f6fb; } .b:disabled { opacity: .6; } .b:focus-visible { outline: 2px solid #1d3fa0; outline-offset: 2px; }`,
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
        let msg = 'The PDF could not be downloaded.';
        try { msg = JSON.parse(await e.error.text()).detail || msg; } catch { /* default */ }
        alert(msg);
      },
    });
  }
}