// The window's stylesheet: Google Calendar's own look, light and dark. The
// package's page is its alone, so the desktop's tokens are set here to Google's
// colours and every control (components/ui) wears them. It is written out, not
// as utility classes: the package build compiles only those the frontend's own
// code names (apps/build.ts).
export const LOOK = `
:root{color-scheme:dark;--ground:#131314;--card:#1b1c1f;--popover:#1b1c1f;--background:#1b1c1f;--foreground:#e3e3e3;--popover-foreground:#e3e3e3;--wash-foreground:#e3e3e3;--muted-foreground:#b4b8be;
--border:#37393d;--input:#8e9299;--wash:#2a2c30;--pick:#004a77;--pickink:#d3ecff;--field:#282a2d;--primary:#a8c7fa;--primary-foreground:#062e6f;--ring:#a8c7fa;--new:#37393b;--bad:#f2b8b5;--now:#f28b82;
--shade:0 1px 3px #0009,0 6px 18px #0008;--h:48px;--gut:56px}
:root[data-mode=light]{color-scheme:light;--ground:#f8fafd;--card:#fff;--popover:#fff;--background:#fff;--foreground:#1f1f1f;--popover-foreground:#1f1f1f;--wash-foreground:#1f1f1f;--muted-foreground:#50545a;
--border:#dde1e6;--input:#747980;--wash:#eef1f6;--pick:#c2e7ff;--pickink:#001d35;--field:#e9eef6;--primary:#0b57d0;--primary-foreground:#fff;--ring:#0b57d0;--new:#fff;--bad:#b3261e;--now:#d93025;
--shade:0 1px 3px #3c40434d,0 6px 18px #3c404333}
body{background:var(--ground);color:var(--foreground);font:14px/1.45 Roboto,"Ubuntu Sans",system-ui,sans-serif;overflow:hidden}
.gc{height:100%;display:grid;grid-template:64px minmax(0,1fr)/256px minmax(0,1fr)}
.gc *,.gc-card *,.gc-form *{min-width:0}
.gc-bar{grid-column:1/-1;display:flex;align-items:center;gap:6px;padding:8px 16px 8px 12px}
.gc-brand{width:196px;display:flex;align-items:center;gap:10px;font-size:21px;margin-left:4px}
.gc-brand svg{width:26px;height:26px}
.gc-icon{width:40px;height:40px;border-radius:50%;color:var(--muted-foreground)}
.gc-icon svg{width:20px;height:20px}
.gc-pill{height:40px;padding:0 20px;border:1px solid var(--input);border-radius:20px;background:none;box-shadow:none;color:var(--foreground);font-size:14px}
.gc-pill:hover{background:var(--wash)}
.gc-title{font-size:21px;margin:0 auto 0 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:10px}
.gc-search{position:relative;width:240px;margin-right:8px}
.gc-search svg{position:absolute;left:14px;top:10px;width:20px;height:20px;color:var(--muted-foreground)}
.gc-search input{height:40px;border:0;border-radius:20px;background:var(--field);padding:0 14px 0 44px;font-size:16px;box-shadow:none}
.gc-side{padding:8px 16px 16px;overflow:auto}
.gc-side .gc-search{display:none}
.gc-new{height:56px;gap:12px;padding:0 24px 0 18px;border:0;border-radius:16px;background:var(--new);color:var(--foreground);box-shadow:var(--shade);font-size:14px}
.gc-new svg{width:20px;height:20px}
.gc-mini{margin:22px 0 18px}
.gc-mini header{display:flex;align-items:center;padding-left:8px}
.gc-mini h2{flex:1;font-weight:500}
.gc-mini header .gc-icon{width:32px;height:32px}
.gc-days{display:grid;grid-template-columns:repeat(7,1fr);justify-items:center;text-align:center;font-size:13px}
.gc-days span{color:var(--muted-foreground);height:28px;line-height:28px}
.gc-days button{width:28px;height:28px;padding:0;border-radius:50%;margin:1px;font-weight:400;font-size:13px}
.gc-days .off{color:var(--muted-foreground)}
.gc-days .on{background:var(--pick);color:var(--pickink)}
.gc-days .now{background:var(--primary);color:var(--primary-foreground);font-weight:500}
.gc-side h3{font-weight:500;margin:14px 8px 4px}
.gc-cal{display:flex;align-items:center;gap:12px;min-height:34px;padding:0 8px;border-radius:17px;cursor:pointer}
.gc-cal:hover{background:var(--wash)}
.gc-cal span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gc-cal button{width:18px;height:18px;border:2px solid var(--c);flex:none}
.gc-cal button[data-state=checked]{background:var(--c);border-color:var(--c);color:var(--k)}
.gc-main{padding:0 16px 16px 0;position:relative}
.gc-panel{height:100%;background:var(--card);border-radius:20px;overflow:hidden;display:flex;flex-direction:column}
.gc-view{flex:1;overflow:auto;overflow-anchor:none;position:relative}
.gc-bad{color:var(--bad);margin:0;overflow-wrap:anywhere}
.gc-panel>.gc-bad{padding:8px 16px;border-top:1px solid var(--border)}
.gc-head{position:sticky;top:0;z-index:4;background:var(--card);display:grid;grid-template-columns:var(--gut) repeat(var(--n),minmax(0,1fr));border-bottom:1px solid var(--border)}
.gc-head>div{text-align:center;padding:8px 3px 4px;color:var(--muted-foreground);font-size:13px;border-left:1px solid var(--border)}
.gc-head>div:first-child{border:0}
.gc-num{display:grid;place-items:center;width:42px;height:42px;padding:0;border-radius:50%;margin:2px auto 4px;font-size:23px;font-weight:400;color:var(--foreground)}
.gc-num.now{background:var(--primary);color:var(--primary-foreground)}
.gc-grid{display:grid;grid-template-columns:var(--gut) repeat(var(--n),minmax(0,1fr));height:calc(24*var(--h))}
.gc-hours{position:relative;color:var(--muted-foreground);font-size:12px}
.gc-hours span{position:absolute;right:8px;transform:translateY(-50%)}
.gc-col{position:relative;border-left:1px solid var(--border);background:repeating-linear-gradient(var(--border) 0 1px,transparent 1px var(--h));cursor:pointer}
.gc-ev{position:absolute;height:auto;border-radius:6px;background:var(--c);color:var(--k);text-align:left;padding:3px 7px;font-size:13px;font-weight:400;line-height:1.3;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch;gap:0;white-space:normal;box-shadow:0 0 0 1px var(--card);touch-action:pan-y}
.gc-ev b,.gc-hit b{font-weight:500;flex:none}
.gc-ev span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none}
.gc-ev.one b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-ev.short{padding-block:2px;font-size:12.5px}
.gc-ev:hover,.gc-chip:hover{background:var(--c);color:var(--k);filter:brightness(1.1)}
.gc-ev.drag{z-index:5;box-shadow:var(--shade);opacity:.9;cursor:grabbing}
.gc-ev:focus-visible,.gc-chip:focus-visible{outline:2px solid var(--ring);outline-offset:1px;z-index:4}
.gc .wait{background:var(--card);color:var(--foreground);box-shadow:inset 0 0 0 1.5px var(--c)}
.gc .said{text-decoration:line-through;opacity:.75}
.gc-tick{position:absolute;left:0;right:0;height:2px;background:var(--now);z-index:3;pointer-events:none}
.gc-tick::before{content:"";position:absolute;left:-6px;top:-5px;width:12px;height:12px;border-radius:50%;background:inherit}
.gc-chip{display:block;width:100%;height:22px;text-align:left;background:var(--c);color:var(--k);border-radius:5px;padding:0 7px;font-size:13px;font-weight:400;line-height:22px;margin-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gc-chip i{font-style:normal}
.gc-chip.time,.gc-chip.time:hover{background:none;color:var(--foreground);box-shadow:none;padding-left:4px}
.gc-chip.time::before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c);margin-right:6px}
.gc-month{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));grid-template-rows:30px;grid-auto-rows:minmax(104px,1fr);min-height:100%}
.gc-month>span{text-align:center;color:var(--muted-foreground);font-size:13px;line-height:30px}
.gc-cell{border-top:1px solid var(--border);border-left:1px solid var(--border);padding:2px 4px;cursor:pointer;overflow:hidden}
.gc-cell .gc-num{width:26px;height:26px;font-size:13px;margin:1px auto 3px}
.gc-cell.off .gc-num:not(.now){color:var(--muted-foreground)}
.gc-more{font-size:13px;padding:0 6px;height:24px}
.gc-hit{display:grid;grid-template-columns:130px 110px minmax(0,1fr);gap:12px;width:100%;height:auto;border-radius:0;text-align:left;padding:12px 20px;border:0;border-bottom:1px solid var(--border);align-items:center;font-size:14px;font-weight:400}
.gc-hit>*{overflow:hidden;text-overflow:ellipsis}
.gc-dot{display:inline-block;width:12px;height:12px;border-radius:4px;background:var(--c);margin-right:10px;vertical-align:-1px;flex:none}
.gc-empty{text-align:center;color:var(--muted-foreground);padding:72px 16px}
.gc-card{width:400px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;border-radius:20px;box-shadow:var(--shade);padding:8px 8px 18px;font-size:14px}
.gc-acts{display:flex;justify-content:flex-end}
.gc-fact{display:grid;grid-template-columns:20px minmax(0,1fr);gap:18px;padding:6px 14px;overflow-wrap:anywhere}
.gc-fact>svg{width:20px;height:20px;color:var(--muted-foreground)}
.gc-fact h2{font-size:22px;line-height:1.25;margin:-5px 0 4px}
.gc-fact p{margin:0}
.gc-fact .gc-link{height:auto;min-height:24px;padding:0;color:var(--primary);white-space:normal;text-align:left;overflow-wrap:anywhere;justify-content:flex-start}
.gc-lines{white-space:pre-wrap}
.gc-busy{margin:auto}
.gc-dim{color:var(--muted-foreground)}
.gc-rsvp{display:flex;align-items:center;gap:8px;margin:12px 14px 0;padding-top:14px;border-top:1px solid var(--border)}
.gc-rsvp>span{flex:1}
.gc-rsvp .gc-pill{height:36px;padding:0 16px}
.gc-rsvp [aria-pressed=true],.gc-slots .gc-pill:hover{background:var(--pick);color:var(--pickink);border-color:transparent}
.gc-form{width:min(600px,calc(100vw - 16px));max-width:none;max-height:calc(100vh - 24px);padding:0;gap:0;border:0;border-radius:24px;box-shadow:var(--shade);overflow:hidden;font-size:14px}
.gc-sheet{display:flex;flex-direction:column;max-height:calc(100vh - 24px)}
.gc-body{overflow:auto;padding:22px 24px 8px;display:grid;gap:14px}
.gc-form h2{font-size:22px;font-weight:400;line-height:1.3;letter-spacing:0;overflow-wrap:anywhere}
.gc-f{display:grid;gap:5px;align-content:start}
.gc-f>label,.gc-label{font-size:13px;color:var(--muted-foreground)}
.gc-f input,.gc-f textarea,.gc-f [data-slot=select-trigger]{height:44px;width:100%;border:1px solid transparent;border-bottom-color:var(--input);border-radius:6px 6px 0 0;background:var(--field);padding:0 12px;font-size:16px;box-shadow:none}
.gc-f textarea{height:76px;padding:10px 12px;resize:vertical}
.gc-f input.big{font-size:21px;height:50px}
.gc-f :is(input,textarea,button):focus-visible,.gc-search input:focus-visible{outline:2px solid var(--ring);outline-offset:1px}
.gc-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.gc-four{display:grid;grid-template-columns:1.25fr 1fr 1fr 1.25fr;gap:8px}
.gc-four.all{grid-template-columns:1fr 1fr}
input[type=time]::-webkit-calendar-picker-indicator{display:none}
.gc-check{display:flex;align-items:center;gap:12px;min-height:32px;cursor:pointer}
.gc-check button[role=checkbox]{width:18px;height:18px;flex:none}
.gc-check input[type=radio]{width:18px;height:18px;padding:0;flex:none;accent-color:var(--primary);box-shadow:none}
.gc-check:has(:disabled){color:var(--muted-foreground);cursor:default}
.gc-add{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}
.gc-who{display:flex;flex-wrap:wrap;gap:6px}
.gc-who li{display:flex;align-items:center;gap:4px;background:var(--field);border-radius:16px;padding:0 4px 0 12px;height:32px;max-width:100%}
.gc-who li>span{overflow:hidden;text-overflow:ellipsis}
.gc-who .gc-icon{width:24px;height:24px}
.gc-who .gc-icon svg{width:14px;height:14px}
.gc-slots{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.gc-slots p{margin:0;width:100%;color:var(--muted-foreground);overflow-wrap:anywhere}
.gc-slots .gc-pill{height:36px;padding:0 14px}
.gc-hues{display:flex;flex-wrap:wrap;gap:12px;margin:8px 5px 6px}
.gc-hues input{appearance:none;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:var(--c);box-shadow:none;cursor:pointer}
.gc-hues input:checked{box-shadow:0 0 0 3px var(--card),0 0 0 5px var(--c)}
.gc-hues input:focus-visible{outline:2px solid var(--ring);outline-offset:6px}
.gc-end{display:flex;justify-content:flex-end;align-items:center;gap:8px;padding:12px 24px 18px}
.gc-end .gc-bad{flex:1}
.gc-btn{height:40px;padding:0 20px;border:0;border-radius:20px;box-shadow:none;font-size:14px}
.gc-btn[data-variant=ghost]{color:var(--primary)}
.gc-why{margin:0;color:var(--muted-foreground);overflow-wrap:anywhere}
.gc-toast{position:fixed;left:24px;bottom:24px;z-index:60;background:var(--foreground);color:var(--ground);border-radius:6px;padding:4px 8px 4px 18px;min-height:48px;display:flex;align-items:center;gap:12px;max-width:calc(100vw - 48px)}
.gc-toast button{color:inherit;text-decoration:underline}
.gc-toast button:hover{background:none;color:inherit}
.gc-stop{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center}
.gc-stop svg{width:40px;height:40px}
.gc-stop h1{font-size:20px}
.gc-stop p{max-width:440px;margin:0;color:var(--muted-foreground);overflow-wrap:anywhere}
.gc-fab{display:none}
@media(max-width:900px){.gc{grid-template-columns:minmax(0,1fr)}.gc-brand{width:auto;margin-right:8px}.gc-brand span,.gc-bar .gc-search{display:none}.gc-main{padding-left:16px}
.gc-side{position:fixed;left:0;top:64px;bottom:0;width:272px;z-index:7;background:var(--ground);box-shadow:var(--shade);border-radius:0 20px 20px 0}
.gc:not(.open) .gc-side{visibility:hidden}.gc-side .gc-search{display:block;width:100%;margin:0}.gc-side .gc-new{display:none}
.gc-fab{display:inline-flex;position:absolute;right:32px;bottom:36px;z-index:5;width:56px;padding:0 18px;background:var(--pick);color:var(--pickink)}}
@media(min-width:901px){.gc.shut{grid-template-columns:minmax(0,1fr)}.shut .gc-side{display:none}.shut .gc-main{padding-left:16px}}
@media(max-width:600px){:root{--gut:46px}.gc-bar{gap:0;padding:8px}.gc-brand{display:none}.gc-title{font-size:18px;margin-left:4px}.gc-pill{padding:0 12px}
.gc-main{padding:0 8px 8px}.gc-fab{right:24px}.gc-head .gc-num{width:34px;height:34px;font-size:18px}.gc-ev{padding:3px 4px}.gc-four,.gc-four.all{grid-template-columns:1fr 1fr}.gc-body{padding:18px 16px 8px}.gc-end{padding:12px 16px 16px}
.gc-hit{grid-template-columns:84px minmax(0,1fr)}.gc-hit .when{display:none}.gc-month{grid-auto-rows:minmax(84px,1fr)}.gc-chip{padding:0 3px;font-size:12px}.gc-chip.time i{display:none}.gc-toast{left:16px}}
`;
