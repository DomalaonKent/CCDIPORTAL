/** Shared styles ng mga dashboard (katumbas ng ccdi-card / ccdi-stat-card / ccdi-badge-* ng lumang system). */
export const DASH_CSS = `
  .wrap { display: flex; flex-direction: column; gap: 1.25rem; }
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
  h1 { font-size: 1.5rem; font-weight: 700; letter-spacing: -.025em; }
  h2 { font-size: 1rem; font-weight: 600; }
  .sub { margin-top: .125rem; font-size: .875rem; color: var(--muted-foreground); }
  .muted { color: var(--muted-foreground); } .xs { font-size: .75rem; } .sm { font-size: .875rem; }
  .grid4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; }
  .grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 1.25rem; }
  .main3 { display: grid; grid-template-columns: 2fr 1fr; gap: 1.25rem; align-items: start; }
  @media (max-width: 1000px) { .grid4 { grid-template-columns: repeat(2, 1fr); } .grid3, .grid2, .main3 { grid-template-columns: 1fr; } }
  .stat { background: #fff; border: 1px solid var(--border); border-radius: 1rem; padding: 1.25rem; box-shadow: 0 1px 2px 0 rgb(0 0 0 / .05); transition: box-shadow .2s, transform .2s; }
  .stat:hover { box-shadow: 0 4px 12px rgb(0 0 0 / .08); transform: translateY(-2px); }
  .cap { font-size: .75rem; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--muted-foreground); }
  .val { font-size: 1.25rem; font-weight: 700; margin-top: .125rem; }
  .card { background: #fff; border: 1px solid var(--border); border-radius: 1rem; box-shadow: 0 1px 2px 0 rgb(0 0 0 / .05); }
  .pad { padding: 1.25rem; }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 1rem 1.25rem; border-bottom: 1px solid var(--border); }
  .rows > * { border-bottom: 1px solid var(--border); } .rows > *:last-child { border-bottom: 0; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: .875rem 1.25rem; }
  .row .l { min-width: 0; } .row .r { text-align: right; flex-shrink: 0; }
  .name { font-size: .875rem; font-weight: 500; } .amt { font-size: .875rem; font-weight: 600; }
  .empty { padding: 3rem 1rem; text-align: center; font-size: .875rem; color: var(--muted-foreground); }
  .green { color: #059669; } .red { color: #dc2626; } .amber { color: #d97706; } .blue { color: #2563eb; }
  .badge { display: inline-flex; align-items: center; border-radius: 9999px; padding: .125rem .625rem; font-size: .75rem; font-weight: 600; }
  .b-green { background: #ecfdf5; color: #047857; box-shadow: inset 0 0 0 1px #a7f3d0; }
  .b-red { background: #fef2f2; color: #b91c1c; box-shadow: inset 0 0 0 1px #fecaca; }
  .b-yellow { background: #fffbeb; color: #b45309; box-shadow: inset 0 0 0 1px #fde68a; }
  .b-blue { background: #eff6ff; color: #1d4ed8; box-shadow: inset 0 0 0 1px #bfdbfe; }
  .b-gray { background: #f3f4f6; color: #4b5563; box-shadow: inset 0 0 0 1px #e5e7eb; }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; border-radius: .75rem; padding: .5rem 1rem; font: inherit; font-size: .875rem; font-weight: 600; text-decoration: none; cursor: pointer; border: 1px solid var(--border); background: #fff; color: var(--foreground); }
  .btn:hover { background: var(--muted); }
  .btn.primary { color: #fff; border: 0; background: linear-gradient(135deg, hsl(222 70% 20%) 0%, hsl(220 80% 32%) 100%); }
  .btn.primary:hover { opacity: .9; }
  .btn[aria-disabled='true'], .btn:disabled { opacity: .5; pointer-events: none; }
  .tile { display: block; border: 1px solid var(--border); border-radius: .75rem; padding: .75rem 1rem; text-decoration: none; color: inherit; font-size: .875rem; font-weight: 500; background: #fff; transition: all .15s; }
  a.tile:hover { border-color: #93c5fd; background: #eff6ff; color: #1d4ed8; }
  .tile.off { opacity: .55; cursor: default; }
  .soon { margin-left: .5rem; font-size: .625rem; font-weight: 700; text-transform: uppercase; background: #f3f4f6; color: #6b7280; border-radius: 9999px; padding: .0625rem .4rem; }
  .bar-row { display: flex; align-items: center; gap: .75rem; }
  .bar-row .lbl { width: 5rem; text-align: right; font-size: .75rem; color: var(--muted-foreground); flex-shrink: 0; }
  .bar-row .track { flex: 1; height: 1.25rem; background: var(--muted); border-radius: 9999px; overflow: hidden; }
  .bar-row .fill { height: 100%; background: #3b82f6; border-radius: 9999px; transition: width .3s; }
  .bar-row .num { width: 6rem; text-align: right; font-size: .75rem; font-weight: 500; flex-shrink: 0; }
`;