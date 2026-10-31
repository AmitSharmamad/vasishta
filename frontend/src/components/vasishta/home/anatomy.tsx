"use client";

// The anatomy of a Unix agent, one picture at a time: the stack (users' side
// on top, hardware at the foot) or the same layers as rings, under a toggle,
// so each gets the whole width. The markup is the reviewed drawing verbatim;
// it is static, so it renders as HTML rather than JSX. The docs carry the
// same drawing (docs/components/diagrams/anatomy.tsx); change it here first.
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import "./anatomy.css";

const STACK = `<div class="stack" aria-label="Layered stack">
    <div class="skin">
      <div class="skinhead"><b>Skin</b><span>swappable theme · changes the look, not the content</span></div>
      <section class="layer pres">
        <h2>Presentation</h2>
        <div class="row">
          <div class="part">
            <b>Chat</b>
            <div class="as">the agent's interface</div>
            <div class="chips"><span class="chip">web</span><span class="chip">TUI</span><span class="chip">mobile</span></div>
          </div>
          <div class="part">
            <b>Gen UI</b>
            <div class="as">UI components the agent composes</div>
            <div class="chips"><span class="chip">answers</span><span class="chip">canvases</span></div>
          </div>
        </div>
      </section>
    </div>
    <div class="arrows one"><i class="arrow"></i></div>

    <div class="world">
    <div class="worldhead"><b>World</b><span>external · every call crosses the gate</span></div>
    <section class="layer apps">
      <h2>Applications</h2>
      <div class="row">
        <div class="part">
          <b>Services</b>
          <div class="as">installed programs</div>
          <div class="chips"><span class="chip">GitHub</span><span class="chip">Stripe</span><span class="chip">Slack</span><span class="chip">…</span></div>
        </div>
        <div class="part">
          <b>Package manager</b>
          <div class="as">apt · dpkg · man</div>
          <div class="chips">
            <span class="chip">install()</span><span class="chip">uninstall()</span><span class="chip">connect()</span>
            <span class="chip">docs_search()</span><span class="chip">docs_fetch()</span>
          </div>
        </div>
      </div>
    </section>
    <div class="arrows one"><i class="arrow"></i></div>

    <section class="layer drivers">
      <h2>Drivers</h2>
      <div class="as">tools · one per protocol</div>
      <div class="row three">
        <div class="part">
          <b>Outbound</b>
          <div class="as">agent reaches out</div>
          <div class="chips"><span class="chip">REST</span><span class="chip">SQL</span><span class="chip">websocket</span></div>
          <div class="sec">security · credentials</div>
        </div>
        <div class="part">
          <b>Inbound</b>
          <div class="as">world wakes the agent</div>
          <div class="chips"><span class="chip">webhooks</span><span class="chip">websocket</span><span class="chip">timers</span></div>
          <div class="sec">security · signature check</div>
        </div>
        <div class="part sandbox">
          <b>Sandbox</b>
          <div class="as">no network · ungated</div>
          <div class="chips"><span class="chip">bash <em>= shell</em></span><span class="chip">python</span></div>
          <div class="sec">security · isolation</div>
          <div class="door"><b>host files</b><br>read-only · asks first</div>
        </div>
      </div>
    </section>
    <div class="gateline"><span>gate · manual = HITL · auto · all but the sandbox</span></div>
    </div>
    <div class="arrows one"><i class="arrow"></i></div>

    <section class="layer kernel">
      <h2>Kernel</h2>
      <div class="as">syscalls · no permission · agent's own use</div>
      <div class="chips">
        <span class="chip">memory</span><span class="chip">pointers</span><span class="chip">spawn</span><span class="chip">man</span><span class="chip">ask</span>
      </div>
    </section>
    <div class="arrows one"><i class="arrow"></i></div>

    <section class="layer hw">
      <h2>Hardware</h2>
      <div class="chips">
        <span class="chip">model <em>= CPU</em></span><span class="chip">context window <em>= RAM</em></span><span class="chip">DB <em>= disk</em></span>
      </div>
    </section>
  </div>`;

const RINGS = `<div class="rings" aria-label="Rings">
    <svg viewBox="0 0 652 652" role="img" aria-label="Concentric rings, each split into the same sections as the stack. Hardware at the centre: model, window, DB. Kernel: memory, pointers, spawn, man, ask, with the gate (manual is HITL) on its outer edge. World: drivers, each with its own security (outbound: credentials; inbound: signature check; sandbox: isolation, no network, no gate, and read-only host files that ask first), then applications (services, package manager). Then presentation, in two parts: chat (web, TUI, mobile) and gen UI (answers, canvases, components the agent composes). Around it all, a thin rim: the skin, a swappable theme.">
      <defs><path id="p1" d="M 238.9 57.8 A 282.0 282.0 0 0 1 413.1 57.8" fill="none"/><path id="p2" d="M 326.0 616.5 A 290.5 290.5 0 0 1 236.2 49.7" fill="none"/><path id="p3" d="M 326.0 599.5 A 273.5 273.5 0 0 1 241.5 65.9" fill="none"/><path id="p4" d="M 415.8 49.7 A 290.5 290.5 0 0 1 326.0 616.5" fill="none"/><path id="p5" d="M 410.5 65.9 A 273.5 273.5 0 0 1 326.0 599.5" fill="none"/><path id="p6" d="M 85.5 124.2 A 314.0 314.0 0 0 1 566.5 124.2" fill="none"/><path id="p7" d="M 254.9 107.3 A 230.0 230.0 0 0 1 397.1 107.3" fill="none"/><path id="p8" d="M 249.1 89.2 A 249 249 0 0 1 402.9 89.2" fill="none"/><path id="p9" d="M 326.0 568.5 A 242.5 242.5 0 0 1 251.1 95.4" fill="none"/><path id="p10" d="M 326.0 551.5 A 225.5 225.5 0 0 1 256.3 111.5" fill="none"/><path id="p11" d="M 400.9 95.4 A 242.5 242.5 0 0 1 326.0 568.5" fill="none"/><path id="p12" d="M 395.7 111.5 A 225.5 225.5 0 0 1 326.0 551.5" fill="none"/><path id="p13" d="M 269.1 151.0 A 184.0 184.0 0 0 1 382.9 151.0" fill="none"/><path id="p14" d="M 281.2 188.1 A 145 145 0 0 1 370.8 188.1" fill="none"/><path id="p15" d="M 174.2 444.6 A 192.66666666666666 192.66666666666666 0 0 1 266.5 142.8" fill="none"/><path id="p16" d="M 190.5 431.9 A 172.0 172.0 0 0 1 272.8 162.4" fill="none"/><path id="p17" d="M 206.7 419.2 A 151.33333333333331 151.33333333333331 0 0 1 279.2 182.1" fill="none"/><path id="p18" d="M 385.5 142.8 A 192.66666666666666 192.66666666666666 0 0 1 477.8 444.6" fill="none"/><path id="p19" d="M 379.2 162.4 A 172.0 172.0 0 0 1 461.5 431.9" fill="none"/><path id="p20" d="M 372.8 182.1 A 151.33333333333331 151.33333333333331 0 0 1 445.3 419.2" fill="none"/><path id="p21" d="M 208.8 417.6 A 148.75 148.75 0 0 0 443.2 417.6" fill="none"/><path id="p22" d="M 196.6 427.1 A 164.25 164.25 0 0 0 455.4 427.1" fill="none"/><path id="p23" d="M 184.4 436.7 A 179.75 179.75 0 0 0 467.6 436.7" fill="none"/><path id="p24" d="M 172.1 446.2 A 195.25 195.25 0 0 0 479.9 446.2" fill="none"/><path id="p25" d="M 294.2 228.0 A 103.0 103.0 0 0 1 357.8 228.0" fill="none"/><path id="p26" d="M 223.8 313.4 A 103.0 103.0 0 0 1 294.2 228.0" fill="none"/><path id="p27" d="M 223.8 313.4 A 103.0 103.0 0 0 0 271.4 413.3" fill="none"/><path id="p28" d="M 271.4 413.3 A 103.0 103.0 0 0 0 380.6 413.3" fill="none"/><path id="p29" d="M 380.6 413.3 A 103.0 103.0 0 0 0 428.2 313.4" fill="none"/><path id="p30" d="M 357.8 228.0 A 103.0 103.0 0 0 1 428.2 313.4" fill="none"/></defs>
      <circle cx="326" cy="326" r="322" fill="var(--skin)" stroke="var(--line)" stroke-dasharray="3 4"/>
      <circle cx="326" cy="326" r="306" fill="var(--pres)" stroke="var(--line)"/>
      <circle cx="326" cy="326" r="258" fill="var(--apps)" stroke="var(--accent)" stroke-width="1.5"/>
      <circle cx="326" cy="326" r="210" fill="var(--drivers)" stroke="var(--line)"/>
      <path d="M 162.9 453.4 A 207 207 0 0 0 489.1 453.4 L 434.0 410.3 A 137 137 0 0 1 218.0 410.3 Z" fill="none" stroke="rgb(255 255 255 / 0.28)" stroke-dasharray="4 4"/>
      <circle cx="326" cy="326" r="134" fill="var(--kernel)" stroke="var(--line)"/>
      <path d="M 431.6 408.5 A 134 134 0 1 0 220.4 408.5" fill="none" stroke="var(--accent)" stroke-width="1.5"/>
      <circle cx="326" cy="326" r="72" fill="var(--hw)" stroke="var(--line)"/>
      <line x1="405.7" y1="80.6" x2="420.6" y2="35.0" stroke="var(--line)" stroke-width="1"/><line x1="246.3" y1="80.6" x2="231.4" y2="35.0" stroke="var(--line)" stroke-width="1"/><line x1="326.0" y1="584.0" x2="326.0" y2="632.0" stroke="var(--line)" stroke-width="1"/><text class="" font-size="13" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p1" startOffset="50%" text-anchor="middle">Presentation</textPath></text><text class="" font-size="10.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p2" startOffset="50%" text-anchor="middle">Chat</textPath></text><text class="sub" font-size="9.5" font-weight="400" letter-spacing="0" dominant-baseline="central"><textPath href="#p3" startOffset="50%" text-anchor="middle">web · TUI · mobile</textPath></text><text class="" font-size="10.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p4" startOffset="50%" text-anchor="middle">Gen UI</textPath></text><text class="sub" font-size="9.5" font-weight="400" letter-spacing="0" dominant-baseline="central"><textPath href="#p5" startOffset="50%" text-anchor="middle">answers · canvases · components the agent composes</textPath></text><text class="" font-size="9.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p6" startOffset="50%" text-anchor="middle">Skin · swappable theme</textPath></text><line x1="390.9" y1="126.3" x2="405.7" y2="80.6" stroke="var(--line)" stroke-width="1"/><line x1="261.1" y1="126.3" x2="246.3" y2="80.6" stroke="var(--line)" stroke-width="1"/><line x1="326.0" y1="536.0" x2="326.0" y2="584.0" stroke="var(--line)" stroke-width="1"/><text class="" font-size="13" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p7" startOffset="50%" text-anchor="middle">Applications</textPath></text><text class="sub" font-size="9.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p8" startOffset="50%" text-anchor="middle">World</textPath></text><text class="" font-size="10.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p9" startOffset="50%" text-anchor="middle">Services</textPath></text><text class="sub" font-size="9.5" font-weight="400" letter-spacing="0" dominant-baseline="central"><textPath href="#p10" startOffset="50%" text-anchor="middle">GitHub · Stripe · Slack · …</textPath></text><text class="" font-size="10.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p11" startOffset="50%" text-anchor="middle">Package manager</textPath></text><text class="sub" font-size="9.5" font-weight="400" letter-spacing="0" dominant-baseline="central"><textPath href="#p12" startOffset="50%" text-anchor="middle">install() · uninstall() · connect() · docs_search() · docs_fetch()</textPath></text><line x1="367.4" y1="198.6" x2="390.9" y2="126.3" stroke="var(--line)" stroke-width="1"/><line x1="284.6" y1="198.6" x2="261.1" y2="126.3" stroke="var(--line)" stroke-width="1"/><text class="" font-size="13" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p13" startOffset="50%" text-anchor="middle">Drivers</textPath></text><text class="acc" font-size="8.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p14" startOffset="50%" text-anchor="middle">gate · HITL</textPath></text><text class="" font-size="10.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p15" startOffset="50%" text-anchor="middle">Outbound</textPath></text><text class="sub" font-size="9.5" font-weight="400" letter-spacing="0" dominant-baseline="central"><textPath href="#p16" startOffset="50%" text-anchor="middle">REST · SQL · websocket</textPath></text><text class="sub" font-size="9" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p17" startOffset="50%" text-anchor="middle">security · credentials</textPath></text><text class="" font-size="10.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p18" startOffset="50%" text-anchor="middle">Inbound</textPath></text><text class="sub" font-size="9.5" font-weight="400" letter-spacing="0" dominant-baseline="central"><textPath href="#p19" startOffset="50%" text-anchor="middle">webhooks · websocket · timers</textPath></text><text class="sub" font-size="9" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p20" startOffset="50%" text-anchor="middle">security · signature check</textPath></text><text class="" font-size="10.5" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p21" startOffset="50%" text-anchor="middle">Sandbox · no network</textPath></text><text class="sub" font-size="9.5" font-weight="400" letter-spacing="0" dominant-baseline="central"><textPath href="#p22" startOffset="50%" text-anchor="middle">bash · python</textPath></text><text class="sub" font-size="9" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p23" startOffset="50%" text-anchor="middle">security · isolation</textPath></text><text class="acc" font-size="9" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p24" startOffset="50%" text-anchor="middle">host files · read-only · asks first</textPath></text><line x1="348.2" y1="257.5" x2="367.4" y2="198.6" stroke="var(--line)" stroke-width="1"/><line x1="303.8" y1="257.5" x2="284.6" y2="198.6" stroke="var(--line)" stroke-width="1"/><line x1="254.5" y1="317.2" x2="193.0" y2="309.7" stroke="var(--line)" stroke-width="1"/><line x1="287.8" y1="387.1" x2="255.0" y2="439.6" stroke="var(--line)" stroke-width="1"/><line x1="364.2" y1="387.1" x2="397.0" y2="439.6" stroke="var(--line)" stroke-width="1"/><line x1="397.5" y1="317.2" x2="459.0" y2="309.7" stroke="var(--line)" stroke-width="1"/><text class="" font-size="13" font-weight="600" letter-spacing="0" dominant-baseline="central"><textPath href="#p25" startOffset="50%" text-anchor="middle">Kernel</textPath></text><text class="" font-size="11" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p26" startOffset="50%" text-anchor="middle">memory</textPath></text><text class="" font-size="11" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p27" startOffset="50%" text-anchor="middle">pointers</textPath></text><text class="" font-size="11" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p28" startOffset="50%" text-anchor="middle">spawn</textPath></text><text class="" font-size="11" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p29" startOffset="50%" text-anchor="middle">man</textPath></text><text class="" font-size="11" font-weight="500" letter-spacing="0" dominant-baseline="central"><textPath href="#p30" startOffset="50%" text-anchor="middle">ask</textPath></text>
      <line x1="258.1" y1="302" x2="393.9" y2="302" stroke="var(--line)"/><line x1="302" y1="302" x2="302" y2="393.9" stroke="var(--line)"/><line x1="350" y1="302" x2="350" y2="393.9" stroke="var(--line)"/><text x="326" y="284" text-anchor="middle" dominant-baseline="central" font-size="13" font-weight="600">Hardware</text><text x="280" y="334" text-anchor="middle" font-size="10" font-weight="500">model</text><text x="280" y="348" text-anchor="middle" font-size="9" class="sub">CPU</text><text x="326" y="334" text-anchor="middle" font-size="10" font-weight="500">window</text><text x="326" y="348" text-anchor="middle" font-size="9" class="sub">RAM</text><text x="372" y="334" text-anchor="middle" font-size="10" font-weight="500">DB</text><text x="372" y="348" text-anchor="middle" font-size="9" class="sub">disk</text>
    </svg>
</div>`;

const VIEWS = [
  ["stack", "Stack", STACK],
  ["rings", "Rings", RINGS],
] as const;

export function Anatomy() {
  return (
    <Tabs defaultValue="stack" className="anatomy m-0">
      <TabsList aria-label="How to draw the anatomy" className="mx-auto mb-6">
        {VIEWS.map(([key, label]) => (
          <TabsTrigger key={key} value={key}>
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
      {VIEWS.map(([key, , markup]) => (
        <TabsContent key={key} value={key} className="wrap">
          <div dangerouslySetInnerHTML={{ __html: markup }} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
