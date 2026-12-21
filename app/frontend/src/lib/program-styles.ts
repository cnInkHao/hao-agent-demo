import type {Program} from './spec';

export function programStyles(theme: Program['theme']) {
  const vars = Object.entries(theme)
    .filter(([key, value]) => /^(accent|paper|board)$/.test(key) && /^#[\da-f]{6}$/i.test(value))
    .map(([key, value]) => `--${key}:${value};`).join('\n  ');
  return `:root {
  ${vars}
  --ink:#211e36; --card:#fff; --line:#dedcec;
}
* { box-sizing:border-box }
body { margin:0; background:var(--paper); color:var(--ink); font:15px/1.5 system-ui }
main { margin:auto; padding:18px; max-width:640px }
.row { display:flex; gap:10px; align-items:center }
.card { margin-top:12px; padding:14px; background:var(--card); border-radius:14px }
button,input,textarea,select { font:inherit; padding:10px 15px; border-radius:12px; border:1px solid var(--line) }
button { background:var(--accent); color:white; border:none; cursor:pointer }
button:active { transform:scale(.96) }
input:not([type=checkbox]) { min-width:0; flex:1 }
input { accent-color:var(--accent) }
.soft { background:var(--paper); color:var(--ink) }
small { color:var(--accent); font-weight:700 }
h1 { font-size:26px }
`;
}
