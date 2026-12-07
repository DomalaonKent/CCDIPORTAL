/**
 * Blue + white na theme na may kaunting red touches para sa student pages
 * (idinadag sa DASH_CSS: .card, .stat, .badge, .btn, .row, atbp.).
 */
export const STUDENT_CSS = `
  /* --- header / hero: blue gradient, red accent stripe --- */
  .hero { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap;
    border-radius: 1rem; padding: 1.25rem 1.5rem 1.25rem 1.75rem; color: #fff; overflow: hidden; box-shadow: 0 4px 6px -1px rgb(0 0 0 / .1);
    background: linear-gradient(135deg, hsl(220 85% 18%) 0%, hsl(215 80% 28%) 60%, hsl(210 75% 35%) 100%); }
  .hero::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: .375rem; background: #dc2626; }
  .hero h1 { color: #fff; } .hero .eyebrow { font-size: .75rem; color: #bfdbfe; margin-bottom: .125rem; }
  .hero .sub { color: rgb(219 234 254 / .85); }
  .hero .meta { display: flex; flex-wrap: wrap; gap: .5rem 1.25rem; margin-top: .5rem; font-size: .8125rem; color: #dbeafe; }
  .hero .meta b { color: #fff; font-weight: 600; }

  /* --- stat cards: blue / red top accent --- */
  .stat.t-blue { border-top: 3px solid #1d4ed8; } .stat.t-red { border-top: 3px solid #dc2626; } .stat.t-green { border-top: 3px solid #059669; }
  .stat.t-amber { border-top: 3px solid #d97706; }
  .val.big { font-size: 1.5rem; }

  /* --- buttons --- */
  .btn.red { color: #fff; border: 0; background: linear-gradient(135deg, #b91c1c 0%, #dc2626 100%); }
  .btn.red:hover { opacity: .92; background: linear-gradient(135deg, #b91c1c 0%, #dc2626 100%); }
  .btn.sm2 { padding: .25rem .75rem; font-size: .75rem; border-radius: .5rem; }
  .btn.outline-red { color: #b91c1c; border-color: #fecaca; background: #fff; } .btn.outline-red:hover { background: #fef2f2; }
  .btn.blue-soft { color: #1d4ed8; border-color: #bfdbfe; background: #eff6ff; } .btn.blue-soft:hover { background: #dbeafe; }

  /* --- alerts --- */
  .alert { display: flex; align-items: flex-start; gap: .75rem; border: 1px solid; border-radius: .75rem; padding: .875rem 1rem; font-size: .875rem; }
  .alert > div { flex: 1; min-width: 0; } .alert .t { font-weight: 600; }
  .alert.blue { border-color: #bfdbfe; background: #eff6ff; color: #1e40af; }
  .alert.red { border-color: #fecaca; background: #fef2f2; color: #991b1b; }
  .alert.green { border-color: #a7f3d0; background: #ecfdf5; color: #047857; }
  .alert.amber { border-color: #fde68a; background: #fffbeb; color: #92400e; }
  .pulse { width: .5rem; height: .5rem; margin-top: .35rem; border-radius: 9999px; background: #3b82f6; animation: pl 1.2s ease-in-out infinite; flex-shrink: 0; }
  @keyframes pl { 50% { opacity: .3; } }
  .pend-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; margin-top: .5rem; border-radius: .5rem; padding: .5rem .75rem; background: rgb(255 255 255 / .6); }

  /* --- tabs: blue text, red underline --- */
  .tabs { display: flex; gap: .25rem; padding: 0 1rem; border-bottom: 1px solid var(--border); overflow-x: auto; }
  .tabs button { border: 0; background: none; padding: .875rem 1rem; font: inherit; font-size: .875rem; font-weight: 500; color: var(--muted-foreground); cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; }
  .tabs button:hover { color: var(--foreground); }
  .tabs button.on { color: #1d4ed8; border-bottom-color: #dc2626; font-weight: 600; }
  .tabs .count { margin-left: .375rem; border-radius: 9999px; background: #dbeafe; color: #1d4ed8; padding: .0625rem .4rem; font-size: .6875rem; font-weight: 700; }
  .tabs .count.r { background: #fee2e2; color: #b91c1c; }

  /* --- tables: light-blue header, red hairline --- */
  .tbl-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: .875rem; }
  table.tbl { width: 100%; border-collapse: collapse; font-size: .875rem; }
  .tbl th { background: #eff6ff; color: #1e3a8a; text-align: left; padding: .75rem 1rem; font-size: .6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; border-bottom: 2px solid #f87171; white-space: nowrap; }
  .tbl td { padding: .75rem 1rem; border-bottom: 1px solid var(--border); vertical-align: middle; }
  .tbl tr:last-child td { border-bottom: 0; } .tbl tbody tr:hover { background: #f8fbff; }
  .tbl .r { text-align: right; } .tbl .c { text-align: center; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .75rem; }
  .sec { font-size: .75rem; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: #1e3a8a; margin-bottom: .75rem; display: flex; align-items: center; gap: .5rem; }
  .sec::before { content: ''; width: .25rem; height: .875rem; border-radius: 2px; background: #dc2626; }
  .infobox { border: 1px solid #bfdbfe; background: #eff6ff; border-radius: .75rem; padding: 1rem; }
  .kv { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; font-size: .875rem; } .kv span { color: var(--muted-foreground); font-size: .75rem; display: block; } .kv b { font-weight: 600; }
  @media (max-width: 800px) { .kv { grid-template-columns: repeat(2, 1fr); } }
  .pager { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .875rem 1.25rem; border-top: 1px solid var(--border); font-size: .8125rem; color: var(--muted-foreground); }
  .pager div { display: flex; gap: .5rem; }
  .filters { display: flex; flex-wrap: wrap; gap: .75rem; padding: 1rem 1.25rem; border-bottom: 1px solid var(--border); }
  .filters .ui-input, .filters .ui-select { width: auto; min-width: 11rem; flex: 1; max-width: 18rem; }
  .filters .grow { flex: 2; max-width: 24rem; }
  .field { display: flex; flex-direction: column; gap: .375rem; } .field .hint { font-size: .75rem; color: var(--muted-foreground); }
  .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem 1.25rem; } .form-grid .full { grid-column: 1 / -1; }
  @media (max-width: 700px) { .form-grid { grid-template-columns: 1fr; } }
  .scroll-empty { padding: 2.5rem 1rem; text-align: center; color: var(--muted-foreground); font-size: .875rem; }
`;