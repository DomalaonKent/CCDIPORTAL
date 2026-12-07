import { Component } from '@angular/core';

@Component({
  selector: 'app-logo',
  template: `
    <div class="logo">
      <div class="box"><img src="/images/logo.png" width="40" height="42" alt="Logo" /></div>
      <span>CCDI Account Portal</span>
    </div>
  `,
  styles: `
    .logo { display: flex; align-items: center; gap: .5rem; }
    .box { display: flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; border-radius: calc(var(--radius) - 2px); background: #fff; }
    img { width: 1.25rem; height: 1.25rem; object-fit: contain; }
    span { font-size: .875rem; font-weight: 600; line-height: 1.25; margin-bottom: .125rem; }
  `,
})
export class AppLogo {}
