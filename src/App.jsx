import { useState, useEffect, useRef, useCallback } from "react";

const CATS = [
  { id:"ciencia",         label:"Ciencia",    emoji:"🔬", color:"#43A047", dark:"#1b5e20" },
  { id:"historia",        label:"Historia",   emoji:"🏛️", color:"#FB8C00", dark:"#e65100" },
  { id:"geografia",       label:"Geografía",  emoji:"🌍", color:"#1E88E5", dark:"#0d47a1" },
  { id:"deportes",        label:"Deportes",   emoji:"⚽", color:"#E53935", dark:"#b71c1c" },
  { id:"arte",            label:"Arte",       emoji:"🎨", color:"#8E24AA", dark:"#4a148c" },
  { id:"entretenimiento", label:"Cine & TV",  emoji:"🎬", color:"#FFB300", dark:"#e65100" },
];
const N = CATS.length;   // 6
const SEG = 360 / N;     // 60°
const FONT = "'Nunito','Fredoka One',system-ui,sans-serif";

// Segments are drawn starting at -90° (top of circle, 12 o'clock).
// Segment i spans: startAngle = -90 + i*SEG  →  endAngle = -90 + (i+1)*SEG
// After the SVG rotates by R°, the screen-angle of segment i's START is:
//   (-90 + i*SEG + R)  mod 360
// The pointer is at 0° (top). Segment i is "under the pointer" when:
//   (-90 + i*SEG + R) mod 360  is in [300°, 360°)  (i.e. within last 60° before wrap)
//   OR  (-90 + i*SEG + R) mod 360  is in [0°, 60°)
// Simpler: the segment whose start angle (mod 360) is the largest value < 360 that is ≤ pointer
// Even simpler: pointer is at 0°, so we look at which segment's midpoint is nearest to 0°.
//
// CLEANEST APPROACH: just compute which segment index is at top given rotation R:
//   angle_of_seg0_start = (-90 + R) mod 360
//   number of segments past 0°: floor( (360 - angle_of_seg0_start) / SEG ) ... complex.
//
// SIMPLEST: don't compute — just pick a target rotation so segment idx lands at top,
// using ONLY additions (no mod, no normalization):
//   We want segment idx center at 0°.
//   Unrotated center of seg idx = -90 + idx*SEG + SEG/2
//   We need: unrotatedCenter + finalRot ≡ 0  (mod 360)
//   finalRot = -unrotatedCenter + k*360  for some integer k
//   We pick k so finalRot > currentRot + 360*MIN_SPINS

const SPIN_DURATION = 4000; // ms

const CS = {
  btn:(bg,fg="#fff",e={})=>({ border:"3px solid rgba(0,0,0,0.25)",borderRadius:50,background:bg,color:fg,
    fontWeight:900,fontFamily:FONT,cursor:"pointer",boxShadow:"0 5px 0 rgba(0,0,0,0.25)",
    transition:"transform .1s,box-shadow .1s",letterSpacing:1,...e }),
  card:(bg,brd)=>({ background:bg,border:`3px solid ${brd}`,borderRadius:20,boxShadow:"0 6px 0 rgba(0,0,0,0.15)" }),
};

function SpotlightBG({ color="#7F77DD" }) {
  return (
    <div style={{position:"absolute",inset:0,overflow:"hidden",zIndex:0}}>
      <div style={{position:"absolute",inset:0,background:"linear-gradient(180deg,#1a1a3e,#2d2060 50%,#1a1a3e)"}}/>
      <div style={{position:"absolute",top:-60,left:"15%",width:120,height:500,background:"linear-gradient(180deg,rgba(255,255,255,0.18),transparent)",transform:"rotate(-15deg)",borderRadius:60}}/>
      <div style={{position:"absolute",top:-60,left:"40%",width:140,height:500,background:"linear-gradient(180deg,rgba(255,255,255,0.22),transparent)",borderRadius:60}}/>
      <div style={{position:"absolute",top:-60,right:"10%",width:130,height:500,background:`linear-gradient(180deg,${color}55,transparent)`,transform:"rotate(18deg)",borderRadius:60}}/>
    </div>
  );
}

function Confetti() {
  const pieces = Array.from({length:28},(_,i)=>({
    id:i, x:Math.random()*100, delay:Math.random()*1.2,
    color:["#FFD700","#FF6B6B","#4ECDC4","#45B7D1","#96CEB4","#FFEAA7","#DDA0DD"][i%7],
    size:8+Math.random()*8, rot:Math.random()*360,
  }));
  return (
    <div style={{position:"absolute",inset:0,overflow:"hidden",pointerEvents:"none",zIndex:10}}>
      <style>{`@keyframes cfall{0%{transform:translateY(-20px) rotate(0deg);opacity:1}100%{transform:translateY(650px) rotate(720deg);opacity:0}}`}</style>
      {pieces.map(p=>(
        <div key={p.id} style={{position:"absolute",left:`${p.x}%`,top:0,width:p.size,height:p.size,
          background:p.color,borderRadius:p.id%3===0?"50%":"2px",
          animation:`cfall 2.5s ${p.delay}s ease-in forwards`,transform:`rotate(${p.rot}deg)`}}/>
      ))}
    </div>
  );
}

function Timer({s,total,cat}){
  const pct=(s/total)*100;
  const col=s<=5?"#F44336":s<=10?"#FF8C00":cat?.color||"#4CAF50";
  return (
    <div style={{textAlign:"center"}}>
      <div style={{fontSize:28,fontWeight:900,color:col,fontVariantNumeric:"tabular-nums",textShadow:"0 2px 0 rgba(0,0,0,0.2)"}}>⏱ {s}s</div>
      <div style={{height:10,background:"rgba(255,255,255,0.2)",borderRadius:10,overflow:"hidden",border:"2px solid rgba(255,255,255,0.3)"}}>
        <div style={{height:"100%",width:`${pct}%`,background:col,borderRadius:10,transition:"width 1s linear,background 0.3s",boxShadow:`0 0 8px ${col}`}}/>
      </div>
    </div>
  );
}

/* ── WHEEL ─────────────────────────────────────────────────────────────── */
// Clean-slate approach:
// 1. Segments are arranged 0..N-1 clockwise starting from the TOP (12 o'clock).
//    Segment i occupies [i*SEG, (i+1)*SEG] degrees, measured clockwise from top.
// 2. The pointer is fixed at the top.
// 3. To land segment idx under the pointer we rotate the wheel by:
//      offset = -(idx * SEG + SEG/2)   [negative = counter the segment's position]
//    then add enough full 360° turns so total is always a large positive number.
// 4. We store the current rotation in a plain ref and set it via inline style state —
//    a single `rot` state number drives the CSS transform directly. Simple, reliable.

function Wheel({ onDone }) {
  const [rot, setRot]         = useState(0);   // current CSS rotation in degrees
  const [spinning, setSpinning] = useState(false);
  const idxRef  = useRef(null); // the winning index, set before animation starts
  const S=290, cx=S/2, cy=S/2, r=cx-14;
  const SEG_COLS = ["#43A047","#FB8C00","#1E88E5","#E53935","#8E24AA","#FFB300"];

  const doSpin = () => {
    if(spinning) return;

    const idx = Math.floor(Math.random() * N);
    idxRef.current = idx;

    // Degrees to rotate so segment idx lands at top:
    // segment idx center is at idx*SEG + SEG/2 degrees from top (clockwise).
    // We need to rotate the wheel counter-clockwise by that amount,
    // which means a negative offset — but we always rotate clockwise (positive),
    // so we go (360 - offset) + multiple full turns.
    const centerAngle = idx * SEG + SEG / 2;                 // 0..360
    const jitter      = (Math.random() - 0.5) * SEG * 0.6;  // random within segment
    const toTop       = (360 - centerAngle + jitter + 360) % 360; // how far to spin in this last partial turn
    const totalSpin   = 360 * 10 + toTop;                    // 10 full spins + landing

    setSpinning(true);
    setRot(prev => prev + totalSpin);
  };

  // When the CSS transition ends, fire the callback with the winning category
  const onTransitionEnd = () => {
    if(!spinning) return;
    setSpinning(false);
    onDone(CATS[idxRef.current]);
  };

  return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:4,paddingTop:8}}>
      <div style={{position:"relative",width:S,height:S}}>
        {/* gold rim */}
        <div style={{position:"absolute",inset:-10,borderRadius:"50%",
          background:"linear-gradient(135deg,#FFE57F,#FFA000,#FFD740,#FF8F00)",
          border:"5px solid #bf6000",
          boxShadow:"0 0 24px rgba(255,160,0,0.6),inset 0 0 12px rgba(0,0,0,0.3)"}}/>

        {/* pointer — above everything via zIndex */}
        <div style={{
          position:"absolute", top:-18, left:"50%", transform:"translateX(-50%)",
          zIndex:20, width:0, height:0,
          borderLeft:"14px solid transparent", borderRight:"14px solid transparent",
          borderTop:"32px solid #E53935",
          filter:"drop-shadow(0 3px 6px rgba(0,0,0,0.8))"
        }}/>
        <svg width={S} height={S} style={{
          position:"relative",zIndex:2,
          transformOrigin:"center",
          transform:`rotate(${rot}deg)`,
          transition: spinning ? "transform 4s cubic-bezier(0.17,0.9,0.3,1)" : "none",
        }}
          onTransitionEnd={onTransitionEnd}
        >
          {CATS.map((c,i)=>{
            // Segments start at TOP (−90° in standard SVG coords = 12 o'clock)
            const a1 = -Math.PI/2 + (i/N)*2*Math.PI;
            const a2 = -Math.PI/2 + ((i+1)/N)*2*Math.PI;
            const x1=cx+r*Math.cos(a1), y1=cy+r*Math.sin(a1);
            const x2=cx+r*Math.cos(a2), y2=cy+r*Math.sin(a2);
            const mid=(a1+a2)/2;
            const tx=cx+r*0.63*Math.cos(mid), ty=cy+r*0.63*Math.sin(mid);
            return (
              <g key={c.id}>
                <path d={`M${cx},${cy} L${x1},${y1} A${r},${r} 0 0,1 ${x2},${y2} Z`}
                  fill={SEG_COLS[i]} stroke="#fff" strokeWidth="3"/>
                <text x={tx} y={ty-9} textAnchor="middle" fontSize="23" dominantBaseline="middle">{c.emoji}</text>
                <text x={tx} y={ty+13} textAnchor="middle" fontSize="9" fill="#fff" fontWeight="900"
                  style={{paintOrder:"stroke",stroke:"rgba(0,0,0,0.55)",strokeWidth:"3.5px"}}>
                  {c.label.toUpperCase()}
                </text>
              </g>
            );
          })}
          <circle cx={cx} cy={cy} r={23} fill="url(#hub)" stroke="#bf6000" strokeWidth="2.5"/>
          <circle cx={cx} cy={cy} r={14} fill="#FFD700" stroke="#FFA000" strokeWidth="1.5"/>
          <defs>
            <radialGradient id="hub" cx="38%" cy="32%">
              <stop offset="0%" stopColor="#FFE082"/>
              <stop offset="100%" stopColor="#FF8F00"/>
            </radialGradient>
          </defs>
        </svg>
      </div>

      <button onClick={doSpin} disabled={spinning} style={{
        ...CS.btn(spinning?"#666":"linear-gradient(180deg,#FFD700,#FFA000)","#3a1a00"),
        padding:"13px 48px",fontSize:17,marginTop:10,
        opacity:spinning?0.6:1,
        boxShadow:spinning?"none":"0 5px 0 #bf6000,0 7px 18px rgba(255,140,0,0.35)"}}>
        {spinning ? "GIRANDO..." : "¡ GIRAR !"}
      </button>
    </div>
  );
}

/* ── CATEGORY POPUP ───────────────────────────────────────────────────── */
function CatPopup({ cat, onGo }) {
  return (
    <div style={{position:"absolute",inset:0,zIndex:50,display:"flex",alignItems:"center",justifyContent:"center",
      background:"rgba(0,0,0,0.75)",backdropFilter:"blur(4px)"}}>
      <div style={{...CS.card(`${cat.color}ee`,"rgba(255,255,255,0.4)"),
        padding:"32px 28px",textAlign:"center",maxWidth:280,width:"90%",
        animation:"popIn 0.4s cubic-bezier(0.34,1.56,0.64,1)"}}>
        <div style={{fontSize:70,lineHeight:1,filter:"drop-shadow(0 4px 8px rgba(0,0,0,0.4))"}}>{cat.emoji}</div>
        <div style={{fontSize:13,color:"rgba(255,255,255,0.8)",fontWeight:700,letterSpacing:3,marginTop:12}}>
          TE HA TOCADO
        </div>
        <div style={{fontSize:30,fontWeight:900,color:"#fff",marginTop:4,
          textShadow:`0 4px 0 ${cat.dark},0 6px 16px rgba(0,0,0,0.4)`,
          WebkitTextStroke:"1px rgba(0,0,0,0.2)"}}>
          {cat.label.toUpperCase()}
        </div>
        <button onClick={onGo} style={{
          ...CS.btn("linear-gradient(180deg,#FFD700,#FF8F00)","#3a1a00"),
          marginTop:22,padding:"13px 36px",fontSize:16,width:"100%",
          boxShadow:"0 5px 0 #bf6000,0 7px 18px rgba(255,140,0,0.35)"}}>
          ¡ IR A LA PREGUNTA !
        </button>
      </div>
    </div>
  );
}

/* ── SHELL ────────────────────────────────────────────────────────────── */
function Shell({children, spotColor="#7F77DD", popup}) {
  return (
    <div style={{minHeight:"100vh",background:"#0a0a1a",display:"flex",justifyContent:"center"}}>
      <style>{`
        @keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
        @keyframes spin2{to{transform:rotate(360deg)}}
        @keyframes popIn{0%{transform:scale(0.4);opacity:0}70%{transform:scale(1.05)}100%{transform:scale(1);opacity:1}}
        .cbtn:active{transform:translateY(3px)!important;box-shadow:0 2px 0 rgba(0,0,0,0.25)!important}
      `}</style>
      <div style={{background:"#1a1a3e",width:"100%",maxWidth:390,position:"relative",overflow:"hidden",paddingBottom:28,minHeight:"100vh"}}>
        <SpotlightBG color={spotColor}/>
        <div style={{position:"relative",zIndex:1}}>{children}</div>
        {/* popup rendered inside shell so overlay covers exactly the game area */}
        {popup}
      </div>
    </div>
  );
}

/* ── APP ──────────────────────────────────────────────────────────────── */
export default function App() {
  const [view,setView]         = useState("home");
  const [score,setScore]       = useState(0);
  const [streak,setStreak]     = useState(0);
  const [round,setRound]       = useState(0);
  const [cat,setCat]           = useState(null);
  const [pendingCat,setPending]= useState(null); // cat waiting for popup confirm
  const [q,setQ]               = useState(null);
  const [chosen,setChosen]     = useState(null);
  const [timeLeft,setTime]     = useState(15);
  const [timedOut,setTO]       = useState(false);
  const [history,setHistory]   = useState([]);
  const [showConf,setConf]     = useState(false);
  const timerRef = useRef(null);
  const abortRef = useRef(null);
  const MAX = 5;

  const stopTimer = () => { if(timerRef.current) clearInterval(timerRef.current); };
  const startTimer = () => {
    stopTimer(); setTime(15);
    timerRef.current = setInterval(()=>{
      setTime(t=>{ if(t<=1){clearInterval(timerRef.current);setTO(true);setChosen("__to__");return 0;} return t-1; });
    },1000);
  };

  // Called after wheel stops — show popup instead of loading immediately
  const onWheelDone = useCallback((chosenCat) => {
    setPending(chosenCat);
  }, []);

  // Called when user taps "IR A LA PREGUNTA" in popup
  const onPopupGo = useCallback(async () => {
    const chosenCat = pendingCat;
    setPending(null);
    setCat(chosenCat);
    setQ(null); setChosen(null); setTO(false);
    setView("loading");

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await fetch("/api/chat",{
        signal:ctrl.signal, method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          model:"claude-sonnet-4-20250514", max_tokens:450,
          system:`Eres un generador de trivia. Responde ÚNICAMENTE con JSON válido, sin backticks ni texto extra.
Formato exacto: {"pregunta":"...","opciones":["...","...","...","..."],"correcta":0,"curiosidad":"..."}
"correcta" = índice 0-3 de la opción correcta.`,
          messages:[{role:"user",content:`Crea UNA pregunta de trivia de dificultad media sobre la categoría: ${chosenCat.label}. 4 opciones plausibles, solo una correcta. Curiosidad breve (1 frase) sobre la respuesta correcta.`}]
        })
      });
      const data = await res.json();
      const raw  = data.content.map(b=>b.text||"").join("");
      const parsed = JSON.parse(raw.replace(/```json|```/g,"").trim());
      if(!parsed.pregunta||!Array.isArray(parsed.opciones)||parsed.opciones.length!==4) throw new Error("bad");
      setQ(parsed); setView("question"); startTimer();
    } catch(e){
      if(e.name==="AbortError") return;
      setQ({pregunta:"Error al cargar. Intenta de nuevo.",opciones:["—","—","—","—"],correcta:-1,curiosidad:""});
      setView("question");
    }
  }, [pendingCat]);

  const answer=(idx)=>{
    if(chosen!==null) return;
    stopTimer(); setChosen(idx);
    const ok=idx===q.correcta;
    const bon=streak>=2?2:1;
    const pts=ok?(timeLeft>=10?3:timeLeft>=5?2:1)*bon:0;
    setScore(s=>s+pts); setStreak(s=>ok?s+1:0);
    setHistory(h=>[...h,{cat,ok,pts}]);
    if(ok){setConf(true);setTimeout(()=>setConf(false),2600);}
  };

  const next=()=>{
    const nr=round+1;
    if(nr>=MAX){setView("results");return;}
    setRound(nr); setView("wheel");
  };

  const restart=()=>{
    stopTimer(); abortRef.current?.abort();
    setView("home");setScore(0);setStreak(0);setRound(0);
    setQ(null);setChosen(null);setHistory([]);setCat(null);setPending(null);
  };

  useEffect(()=>()=>{stopTimer();abortRef.current?.abort();},[]);

  const letters=["A","B","C","D"];
  const optColors=["#9C27B0","#4CAF50","#FF8C00","#2196F3"];

  /* HOME */
  if(view==="home") return (
    <Shell>
      <div style={{textAlign:"center",padding:"28px 20px 16px"}}>
        <div style={{fontSize:72,animation:"float 3s ease-in-out infinite",display:"inline-block",
          filter:"drop-shadow(0 8px 16px rgba(0,0,0,0.4))"}}>🧠</div>
        <div style={{fontSize:28,fontWeight:900,letterSpacing:2,color:"#FFD700",
          textShadow:"0 3px 0 #e65100,0 5px 10px rgba(0,0,0,0.3)"}}>TRIVIA</div>
        <div style={{fontSize:22,fontWeight:900,letterSpacing:3,color:"#fff",
          textShadow:"0 3px 0 rgba(0,0,0,0.4)"}}>BRAINIACS</div>
        <div style={{fontSize:11,color:"rgba(255,255,255,0.6)",letterSpacing:3,marginTop:4}}>POWERED BY IA · 5 RONDAS</div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,padding:"0 16px"}}>
        {CATS.map(c=>(
          <div key={c.id} style={{...CS.card(`${c.color}33`,"rgba(255,255,255,0.2)"),
            padding:"14px 10px",textAlign:"center",background:`linear-gradient(135deg,${c.color}44,${c.color}11)`}}>
            <div style={{fontSize:30}}>{c.emoji}</div>
            <div style={{fontSize:12,fontWeight:900,color:"#fff",marginTop:6,
              textShadow:"0 1px 4px rgba(0,0,0,0.4)",letterSpacing:1}}>{c.label.toUpperCase()}</div>
          </div>
        ))}
      </div>
      <div style={{display:"flex",gap:8,padding:"12px 16px 0"}}>
        {[["⚡","IA en vivo"],["🔥","Racha ×2"],["⏱️","15 seg"]].map(([ico,t])=>(
          <div key={t} style={{flex:1,background:"rgba(255,255,255,0.1)",border:"2px solid rgba(255,255,255,0.2)",
            borderRadius:14,padding:"10px 4px",textAlign:"center"}}>
            <div style={{fontSize:20}}>{ico}</div>
            <div style={{fontSize:10,fontWeight:800,color:"rgba(255,255,255,0.85)",marginTop:3}}>{t}</div>
          </div>
        ))}
      </div>
      <div style={{padding:"20px 16px 0"}}>
        <button className="cbtn" onClick={()=>setView("wheel")}
          style={{...CS.btn("linear-gradient(180deg,#FFD700,#FF8F00)","#3a1a00"),
            width:"100%",padding:"16px",fontSize:20,
            boxShadow:"0 6px 0 #bf6000,0 8px 20px rgba(255,140,0,0.4)"}}>
          ¡ JUGAR AHORA !
        </button>
      </div>
    </Shell>
  );

  /* WHEEL */
  if(view==="wheel") return (
    <Shell popup={pendingCat ? <CatPopup cat={pendingCat} onGo={onPopupGo}/> : null}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"18px 16px 6px"}}>
        <div style={{background:"rgba(255,255,255,0.15)",border:"2px solid rgba(255,255,255,0.3)",
          borderRadius:20,padding:"5px 14px",fontSize:12,fontWeight:800}}>Ronda {round+1}/{MAX}</div>
        <div style={{fontSize:15,fontWeight:900,color:"#FFD700",textShadow:"0 2px 0 rgba(0,0,0,0.3)"}}>⭐ {score} pts</div>
        {streak>=2&&<div style={{background:"rgba(255,160,0,0.25)",border:"2px solid #FFB300",
          borderRadius:20,padding:"4px 12px",fontSize:13,color:"#FFD700",fontWeight:900}}>🔥 ×{streak}</div>}
      </div>
      <div style={{textAlign:"center",marginBottom:16}}>
        <span style={{fontSize:13,color:"rgba(255,255,255,0.7)",fontWeight:700,letterSpacing:2}}>GIRA LA RULETA</span>
      </div>
      <div style={{display:"flex",justifyContent:"center",padding:"0 10px",marginTop:8}}>
        <Wheel onDone={onWheelDone}/>
      </div>
    </Shell>
  );

  /* LOADING */
  if(view==="loading") return (
    <Shell spotColor={cat?.color}>
      <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
        height:580,gap:20}}>
        <div style={{fontSize:70,animation:"float 1s ease-in-out infinite"}}>{cat?.emoji}</div>
        <div style={{...CS.card(`${cat?.color}55`,"rgba(255,255,255,0.3)"),padding:"12px 28px",textAlign:"center"}}>
          <div style={{fontSize:16,fontWeight:900,letterSpacing:2}}>{cat?.label?.toUpperCase()}</div>
        </div>
        <div style={{width:42,height:42,border:"4px solid rgba(255,255,255,0.2)",
          borderTop:`4px solid ${cat?.color}`,borderRadius:"50%",animation:"spin2 0.7s linear infinite"}}/>
        <p style={{color:"rgba(255,255,255,0.6)",fontSize:13,fontWeight:700,letterSpacing:1,margin:0}}>Preparando pregunta…</p>
      </div>
    </Shell>
  );

  /* QUESTION */
  if(view==="question"&&q) return (
    <Shell spotColor={cat?.color}>
      {showConf&&<Confetti/>}
      <div style={{padding:"14px 14px 0"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
          <div style={{background:cat?.color,border:"2px solid rgba(255,255,255,0.4)",color:"#fff",
            borderRadius:20,padding:"5px 14px",fontSize:12,fontWeight:900,boxShadow:`0 3px 0 ${cat?.dark}`}}>
            {cat?.emoji} {cat?.label.toUpperCase()}
          </div>
          <div style={{fontSize:13,fontWeight:800,color:"#FFD700"}}>R{round+1}/{MAX} · ⭐{score}</div>
        </div>
        {chosen===null&&<Timer s={timeLeft} total={15} cat={cat}/>}
        <div style={{...CS.card("rgba(255,255,255,0.12)","rgba(255,255,255,0.3)"),
          padding:"16px",fontSize:15,fontWeight:700,color:"#fff",lineHeight:1.6,marginTop:12,minHeight:88}}>
          {q.pregunta}
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:8,marginTop:12}}>
          {q.opciones.map((op,i)=>{
            if(!op||op==="—") return null;
            const isRight=i===q.correcta, isPicked=chosen===i;
            let bg=`${optColors[i]}22`, brd=`2px solid ${optColors[i]}88`, sh="none";
            if(chosen!==null){
              if(isRight){bg="#1B5E2088";brd="3px solid #4CAF50";sh="0 0 12px rgba(76,175,80,0.5)";}
              else if(isPicked){bg="#B71C1C88";brd="3px solid #F44336";sh="0 0 12px rgba(244,67,54,0.5)";}
            }
            return (
              <button key={i} className="cbtn" onClick={()=>answer(i)} disabled={chosen!==null}
                style={{background:bg,border:brd,borderRadius:14,padding:"12px 14px",textAlign:"left",
                  fontSize:14,color:"#fff",cursor:chosen!==null?"default":"pointer",
                  display:"flex",alignItems:"center",gap:10,fontFamily:FONT,fontWeight:700,boxShadow:sh,transition:"all 0.2s"}}>
                <span style={{width:30,height:30,borderRadius:"50%",flexShrink:0,
                  background:chosen!==null&&isRight?"#4CAF50":chosen!==null&&isPicked?"#F44336":optColors[i],
                  border:"2px solid rgba(255,255,255,0.4)",color:"#fff",
                  display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,fontWeight:900}}>
                  {letters[i]}
                </span>
                <span style={{flex:1}}>{op}</span>
                {chosen!==null&&isRight&&<span style={{fontSize:18}}>✅</span>}
                {chosen!==null&&isPicked&&!isRight&&<span style={{fontSize:18}}>❌</span>}
              </button>
            );
          })}
        </div>
        {chosen!==null&&(
          <div style={{...CS.card(chosen===q.correcta?"#1B5E20cc":"#B71C1Ccc",
              chosen===q.correcta?"#4CAF50":"#F44336"),
            padding:"14px",marginTop:12,animation:"popIn 0.4s ease-out"}}>
            <p style={{margin:"0 0 6px",fontWeight:900,fontSize:16,color:"#fff",textShadow:"0 1px 4px rgba(0,0,0,0.4)"}}>
              {timedOut?"⏰ ¡Tiempo agotado!":chosen===q.correcta?`✅ ¡CORRECTO! +${history[history.length-1]?.pts} pts`:`❌ Era: ${q.opciones[q.correcta]}`}
            </p>
            {q.curiosidad&&<p style={{margin:0,fontSize:12,color:"rgba(255,255,255,0.85)",lineHeight:1.5}}>💡 {q.curiosidad}</p>}
            {streak>=3&&chosen===q.correcta&&<p style={{margin:"8px 0 0",fontSize:13,color:"#FFD700",fontWeight:900}}>🔥 ¡RACHA ×{streak}! Bonus ×2</p>}
            <button className="cbtn" onClick={next}
              style={{...CS.btn("linear-gradient(180deg,#FFD700,#FF8F00)","#3a1a00"),
                marginTop:12,width:"100%",padding:"12px",fontSize:15,boxShadow:"0 4px 0 #bf6000"}}>
              {round+1>=MAX?"VER RESULTADOS →":"SIGUIENTE →"}
            </button>
          </div>
        )}
      </div>
    </Shell>
  );

  /* RESULTS */
  if(view==="results"){
    const ok=history.filter(h=>h.ok).length;
    const pct=Math.round((ok/MAX)*100);
    const [medal,msg]=pct>=80?["🥇","¡Eres un GENIO!"]:pct>=60?["🥈","¡Muy bien!"]:pct>=40?["🥉","Buen intento"]:["😅","¡Sigue practicando!"];
    return (
      <Shell>
        <Confetti/>
        <div style={{padding:"28px 16px 0",textAlign:"center"}}>
          <div style={{fontSize:68,animation:"float 2s ease-in-out infinite",display:"inline-block"}}>{medal}</div>
          <h2 style={{margin:"10px 0 4px",fontSize:24,fontWeight:900,color:"#FFD700",
            textShadow:"0 3px 0 #bf6000,0 5px 15px rgba(0,0,0,0.4)"}}>{msg}</h2>
          <p style={{margin:0,color:"rgba(255,255,255,0.6)",fontSize:11,letterSpacing:3,fontWeight:700}}>PARTIDA TERMINADA</p>
        </div>
        <div style={{...CS.card("rgba(255,215,0,0.15)","rgba(255,215,0,0.4)"),margin:"16px",padding:"20px",textAlign:"center"}}>
          <div style={{fontSize:50,fontWeight:900,color:"#FFD700",textShadow:"0 4px 0 #bf6000"}}>{score}</div>
          <div style={{color:"rgba(255,255,255,0.6)",fontSize:11,letterSpacing:2,fontWeight:700}}>PUNTOS TOTALES</div>
          <div style={{marginTop:10,fontSize:17,color:"#fff",fontWeight:800}}>{ok}/{MAX} correctas · {pct}%</div>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:8,padding:"0 16px"}}>
          {history.map((h,i)=>(
            <div key={i} style={{...CS.card(h.ok?"rgba(76,175,80,0.2)":"rgba(244,67,54,0.2)",
                h.ok?"rgba(76,175,80,0.5)":"rgba(244,67,54,0.5)"),
              padding:"11px 14px",display:"flex",alignItems:"center",gap:10}}>
              <span style={{fontSize:22}}>{h.cat.emoji}</span>
              <span style={{flex:1,fontSize:13,color:"#fff",fontWeight:800}}>{h.cat.label}</span>
              <span style={{fontSize:13,fontWeight:900,color:h.ok?"#69F0AE":"#FF8A80"}}>{h.ok?`+${h.pts} pts`:"—"}</span>
              <span style={{fontSize:18}}>{h.ok?"✅":"❌"}</span>
            </div>
          ))}
        </div>
        <div style={{padding:"20px 16px 0"}}>
          <button className="cbtn" onClick={restart}
            style={{...CS.btn("linear-gradient(180deg,#FFD700,#FF8F00)","#3a1a00"),
              width:"100%",padding:"15px",fontSize:17,
              boxShadow:"0 6px 0 #bf6000,0 8px 20px rgba(255,140,0,0.4)"}}>
            🔄 JUGAR DE NUEVO
          </button>
        </div>
      </Shell>
    );
  }
}