const FONT =
  'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,"Noto Sans Khmer","Khmer UI","Leelawadee UI",sans-serif';

export const CSS = `
:host{all:initial}
*,*::before,*::after{box-sizing:border-box}
.root{--bg:#fff;--surface:#f3f4f6;--text:#111827;--muted:#4b5563;--border:#e5e7eb;--ac:var(--ac-l);
--shadow:0 12px 40px rgba(17,24,39,.18),0 2px 8px rgba(17,24,39,.08);
font-family:${FONT};font-size:15px;line-height:1.6;color:var(--text);-webkit-text-size-adjust:100%}
@media (prefers-color-scheme:dark){.root{color-scheme:dark;--bg:#1c2026;--surface:#2a2f37;--text:#f3f4f6;--muted:#b8c0cc;--border:#3b424c;--ac:var(--ac-d);--shadow:0 12px 40px rgba(0,0,0,.55)}}
button,textarea{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:2px solid var(--text);outline-offset:2px;box-shadow:0 0 0 5px var(--bg)}
[hidden]{display:none!important}
.sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}

.launcher{position:fixed;bottom:20px;right:20px;min-width:56px;height:56px;padding:0 16px;border:0;border-radius:28px;
background:var(--p);color:var(--on);display:inline-flex;align-items:center;justify-content:center;gap:8px;font-weight:600;
box-shadow:var(--shadow);transition:transform .15s ease}
.launcher:hover{transform:translateY(-2px)}
.launcher svg{width:24px;height:24px;flex:none}
[data-pos=bottom-left] .launcher{right:auto;left:20px}

.panel{position:fixed;bottom:88px;right:20px;width:380px;max-width:calc(100vw - 24px);height:min(620px,calc(100vh - 110px));
display:flex;flex-direction:column;background:var(--bg);border:1px solid var(--border);border-radius:20px;box-shadow:var(--shadow);
overflow:hidden;opacity:0;visibility:hidden;transform:translateY(12px) scale(.98);transform-origin:bottom right;
transition:opacity .18s ease,transform .18s ease,visibility 0s linear .18s}
[data-pos=bottom-left] .panel{right:auto;left:20px;transform-origin:bottom left}
[data-open] .panel{opacity:1;visibility:visible;transform:none;transition-delay:0s}

header{display:flex;align-items:center;gap:8px;padding:10px 8px 10px 16px;background:var(--p);color:var(--on);flex:none}
header h2{flex:1;margin:0;font-size:16px;font-weight:600;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.icon{width:44px;height:44px;border:0;border-radius:50%;background:transparent;color:inherit;display:inline-flex;align-items:center;justify-content:center}
.icon:hover{background:rgba(127,127,127,.25)}
.icon svg{width:22px;height:22px}

.log{flex:1;min-height:0;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:12px;overscroll-behavior:contain}
.msg{display:flex;flex-direction:column;max-width:88%;gap:6px}
.msg.user{align-self:flex-end;align-items:flex-end}
.msg.assistant{align-self:flex-start;align-items:flex-start}
.bubble{padding:9px 14px;border-radius:18px;background:var(--surface);overflow-wrap:anywhere;word-break:break-word;min-width:0;max-width:100%}
.user .bubble{background:var(--p);color:var(--on);border-bottom-right-radius:6px;white-space:pre-wrap}
.assistant .bubble{border-bottom-left-radius:6px}
.bubble p{margin:0}
.bubble p+p,.bubble p+ul,.bubble p+ol,.bubble ul+p,.bubble ol+p,.bubble pre+p,.bubble p+pre{margin-top:8px}
.bubble ul,.bubble ol{margin:0;padding-left:22px}
.bubble code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em;background:rgba(127,127,127,.2);padding:1px 5px;border-radius:5px}
.bubble pre{margin:0;padding:10px 12px;border-radius:10px;background:rgba(127,127,127,.18);overflow-x:auto;max-width:100%}
.bubble pre code{background:none;padding:0;white-space:pre}
.bubble a{color:var(--ac);text-decoration:underline;text-underline-offset:2px}
.bubble .host{color:var(--muted);font-size:.85em}
.stopped{font-size:12px;color:var(--muted)}

.dots{display:inline-flex;gap:4px;padding:6px 0;vertical-align:middle}
.dots i{width:7px;height:7px;border-radius:50%;background:var(--muted);animation:blink 1.2s infinite ease-in-out}
.dots i:nth-child(2){animation-delay:.15s}
.dots i:nth-child(3){animation-delay:.3s}
@keyframes blink{0%,80%,100%{opacity:.25;transform:scale(.85)}40%{opacity:1;transform:scale(1)}}

.sources{display:flex;flex-wrap:wrap;gap:6px;max-width:100%}
.chip{display:inline-block;max-width:100%;padding:2px 10px;border:1px solid var(--border);border-radius:12px;font-size:12px;line-height:1.7;color:var(--muted);
background:var(--bg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.error{padding:10px 14px;border-radius:14px;border:1px solid var(--border);background:var(--surface);font-size:14px;max-width:100%}
.error button,.notice button{margin-top:6px;display:block;min-height:44px;padding:0 16px;border:1px solid var(--ac);border-radius:22px;background:transparent;color:var(--ac);font-weight:600}
.notice{margin:0 16px 8px;padding:10px 14px;border-radius:14px;background:var(--surface);border:1px solid var(--border);font-size:14px}

.suggest{display:flex;flex-direction:column;align-items:flex-start;gap:8px;padding:0 16px 12px}
.suggest button{min-height:44px;max-width:100%;padding:6px 16px;border:1px solid var(--border);border-radius:22px;background:var(--bg);color:var(--ac);text-align:start;overflow-wrap:anywhere}
.suggest button:hover{background:var(--surface)}
.suggest p{margin:0;font-size:12px;color:var(--muted)}

form{display:flex;align-items:flex-end;gap:8px;padding:10px 12px 12px;border-top:1px solid var(--border);background:var(--bg);flex:none}
textarea{flex:1;min-width:0;resize:none;min-height:44px;max-height:120px;padding:10px 16px;border:1px solid var(--border);border-radius:22px;background:var(--surface);line-height:1.5;overflow-y:auto}
textarea::placeholder{color:var(--muted)}
textarea:disabled{opacity:.6}
.act{flex:none;width:44px;height:44px;border:0;border-radius:50%;background:var(--p);color:var(--on);display:inline-flex;align-items:center;justify-content:center}
.act:disabled{opacity:.45;cursor:not-allowed}
.act svg{width:20px;height:20px}

@media (max-width:480px){
.panel,[data-pos=bottom-left] .panel{left:8px;right:8px;top:8px;bottom:8px;width:auto;max-width:none;height:auto;border-radius:16px}
[data-open] .launcher{display:none}
.launcher{bottom:16px;right:16px}
[data-pos=bottom-left] .launcher{left:16px}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;