import { Injectable, signal } from '@angular/core';

export type Theme = 'light' | 'dark' | 'system';
export type TextSize = 'normal' | 'large';

/** Itsura ng portal: naaalala sa browser na ito. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private system = window.matchMedia('(prefers-color-scheme: dark)');
  theme = signal((localStorage.getItem('ccdi:theme') as Theme) || 'light');
  textSize = signal((localStorage.getItem('ccdi:text') as TextSize) || 'normal');

  constructor() {
    this.system.addEventListener('change', () => this.apply());
    this.apply();
  }
  setTheme(t: Theme): void { localStorage.setItem('ccdi:theme', t); this.theme.set(t); this.apply(); }
  setTextSize(s: TextSize): void { localStorage.setItem('ccdi:text', s); this.textSize.set(s); this.apply(); }

  private apply(): void {
    const el = document.documentElement;
    el.classList.toggle('dark', this.theme() === 'dark' || (this.theme() === 'system' && this.system.matches));
    el.style.fontSize = this.textSize() === 'large' ? '112.5%' : '';
  }
}