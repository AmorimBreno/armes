/**
 * Bibliotecas embutidas para os artefatos (docs/ARTEFATOS.md, "Bibliotecas"). O agente referencia pelo nome, sem rede:
 *
 *   <link rel="stylesheet" href="armes:lib/estilo.css">
 *   <script src="armes:lib/graficos.js"></script>
 *   <script src="armes:lib/markdown.js"></script>
 *
 * Ao registrar, o núcleo troca a referência pelo conteúdo (o artefato vira um arquivo único). Todas são código próprio
 * do Armes (mesma licença do repositório), pequenas e sem dependências. Ficam como texto aqui (e não como .js soltos)
 * para irem junto com o núcleo compilado sem passo de cópia. O texto não usa crase nem `${`, para caber num literal.
 */

/** Estilo base: tipografia, tabela, cartões e cores que seguem o tema claro/escuro do sistema. */
const ESTILO = String.raw`:root{color-scheme:light dark;--bg:#f7f7f7;--surface:#fff;--ink:#16161a;--ink-2:#55555f;--line:#e3e3e8;--accent:#3d63dd;--ok:#2f8f5b;--warn:#b7791f;--err:#c2410c;--r:10px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
@media (prefers-color-scheme:dark){:root{--bg:#0c0c0d;--surface:#17171a;--ink:#ececf1;--ink-2:#a1a1ab;--line:#2a2a30;--accent:#7b9bff;--ok:#5cc58c;--warn:#e2b04f;--err:#f0855c}}
*{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--ink);font-size:14px;line-height:1.5}
body{padding:20px}h1,h2,h3{margin:0 0 .5em;line-height:1.25}h1{font-size:20px}h2{font-size:16px}h3{font-size:14px}
p{margin:0 0 .75em}small,.sub{color:var(--ink-2)}
.cartoes{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:0 0 16px}
.cartao{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:12px 14px}
.cartao strong{display:block;font-size:20px}
table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--line);border-radius:var(--r);overflow:hidden;margin:0 0 16px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}th{font-weight:600;color:var(--ink-2);font-size:12px}
tr:last-child td{border-bottom:0}td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.etq{display:inline-block;padding:1px 8px;border-radius:999px;font-size:12px;background:color-mix(in srgb,var(--ink) 8%,transparent)}
.etq.ok{color:var(--ok)}.etq.warn{color:var(--warn)}.etq.err{color:var(--err)}
.grafico{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:12px;margin:0 0 16px}
code,pre{font-family:ui-monospace,"Cascadia Code",Consolas,monospace;font-size:13px}pre{background:var(--surface);border:1px solid var(--line);border-radius:var(--r);padding:10px;overflow:auto}
`;

/**
 * Gráficos de barras e de linhas em SVG (sem dependências). API:
 *   ArmesGraficos.barras(el, { rotulos: ["A","B"], series: [{ nome: "Custo", valores: [1, 2], cor?: "#3d63dd" }], titulo?, formato?: (n) => texto })
 *   ArmesGraficos.linhas(el, { ...igual })
 * `el` = elemento ou seletor. Desenha no tamanho do elemento (viewBox), com legenda quando há mais de uma série,
 * títulos acessíveis (role=img + <title>) e cores que seguem o tema. Devolve o <svg>.
 */
const GRAFICOS = String.raw`(function(g){"use strict";
var NS="http://www.w3.org/2000/svg";
var CORES=["#3d63dd","#e0823d","#2f8f5b","#8b5cf6","#c2410c","#0e9fb4"];
function mk(t,a,txt){var e=document.createElementNS(NS,t);for(var k in a)e.setAttribute(k,a[k]);if(txt!=null)e.textContent=String(txt);return e;}
function alvo(el){return typeof el==="string"?document.querySelector(el):el;}
function fmtPadrao(n){var a=Math.abs(n);if(a>=1e6)return(n/1e6).toFixed(1)+" mi";if(a>=1e3)return(n/1e3).toFixed(1)+" mil";return a>0&&a<1?n.toFixed(a<0.01?4:2):String(Math.round(n*100)/100);}
function passo(max){if(max<=0)return 1;var p=Math.pow(10,Math.floor(Math.log10(max/4))),m=max/4/p;return(m>5?10:m>2?5:m>1?2:1)*p;}
function cores(){var s=getComputedStyle(document.documentElement);var v=function(n,d){var x=s.getPropertyValue(n).trim();return x||d;};
var esc=matchMedia("(prefers-color-scheme: dark)").matches;return{ink:v("--ink",esc?"#ececf1":"#16161a"),ink2:v("--ink-2",esc?"#a1a1ab":"#55555f"),line:v("--line",esc?"#2a2a30":"#e3e3e8")};}
function base(el,o,tipo){
el=alvo(el);if(!el)throw new Error("ArmesGraficos: elemento não encontrado");
var rot=(o&&o.rotulos)||[],ser=((o&&o.series)||[]).filter(function(s){return s&&s.valores;});
var fmt=(o&&o.formato)||fmtPadrao,c=cores();
var W=Math.max(240,el.clientWidth||480),H=Math.max(160,(o&&o.altura)||Math.round(W*0.45));
var leg=ser.length>1?22:0,top=(o&&o.titulo?24:8)+leg,esq=52,dir=12,baixo=28;
var svg=mk("svg",{viewBox:"0 0 "+W+" "+H,width:"100%",role:"img","font-family":"inherit","font-size":"11"});
svg.appendChild(mk("title",{},(o&&o.titulo)||(tipo==="barras"?"Gráfico de barras":"Gráfico de linhas")));
if(o&&o.titulo)svg.appendChild(mk("text",{x:0,y:14,fill:c.ink,"font-size":"13","font-weight":"600"},o.titulo));
var max=0;ser.forEach(function(s){s.valores.forEach(function(v){if(+v>max)max=+v;});});
var st=passo(max),topo=Math.max(st,Math.ceil(max/st)*st),ah=H-top-baixo,aw=W-esq-dir;
var y=function(v){return top+ah-(v/topo)*ah;};
for(var t=0;t<=topo+1e-9;t+=st){var yy=y(t);svg.appendChild(mk("line",{x1:esq,x2:W-dir,y1:yy,y2:yy,stroke:c.line}));svg.appendChild(mk("text",{x:esq-6,y:yy+4,"text-anchor":"end",fill:c.ink2},fmt(t)));}
var n=Math.max(1,rot.length),fx=aw/n;
rot.forEach(function(r,i){svg.appendChild(mk("text",{x:esq+fx*i+fx/2,y:H-8,"text-anchor":"middle",fill:c.ink2},String(r).length>14?String(r).slice(0,13)+"…":r));});
if(leg){var lx=0;ser.forEach(function(s,i){var cor=s.cor||CORES[i%CORES.length];svg.appendChild(mk("rect",{x:lx,y:top-leg+2,width:10,height:10,rx:2,fill:cor}));var tx=mk("text",{x:lx+14,y:top-leg+11,fill:c.ink},s.nome||("Série "+(i+1)));svg.appendChild(tx);lx+=24+String(s.nome||"Série 0").length*6.5;});}
return{el:el,svg:svg,ser:ser,rot:rot,fmt:fmt,c:c,y:y,esq:esq,fx:fx,n:n,top:top,ah:ah};}
function barras(el,o){var b=base(el,o,"barras"),k=Math.max(1,b.ser.length),bw=Math.max(2,(b.fx*0.7)/k);
b.ser.forEach(function(s,si){var cor=s.cor||CORES[si%CORES.length];s.valores.forEach(function(v,i){v=+v||0;var x=b.esq+b.fx*i+b.fx*0.15+bw*si,yy=b.y(v);
var r=b.svg.appendChild(mk("rect",{x:x,y:yy,width:bw-1,height:Math.max(0,b.top+b.ah-yy),rx:2,fill:cor}));r.appendChild(mk("title",{},(b.rot[i]!=null?b.rot[i]+": ":"")+b.fmt(v)));});});
b.el.innerHTML="";b.el.appendChild(b.svg);return b.svg;}
function linhas(el,o){var b=base(el,o,"linhas");
b.ser.forEach(function(s,si){var cor=s.cor||CORES[si%CORES.length],pts=s.valores.map(function(v,i){return[b.esq+b.fx*i+b.fx/2,b.y(+v||0)];});
b.svg.appendChild(mk("polyline",{points:pts.map(function(p){return p.join(",");}).join(" "),fill:"none",stroke:cor,"stroke-width":2,"stroke-linejoin":"round"}));
pts.forEach(function(p,i){var ci=b.svg.appendChild(mk("circle",{cx:p[0],cy:p[1],r:3,fill:cor}));ci.appendChild(mk("title",{},(b.rot[i]!=null?b.rot[i]+": ":"")+b.fmt(+s.valores[i]||0)));});});
b.el.innerHTML="";b.el.appendChild(b.svg);return b.svg;}
g.ArmesGraficos={barras:barras,linhas:linhas,formato:fmtPadrao};
})(window);
`;

/**
 * Markdown mínimo e seguro (escapa todo HTML): títulos, negrito, itálico, código, blocos de código, listas, citações,
 * tabelas simples e links (só texto e href http/https/#). API: ArmesMarkdown.render(texto) -> HTML;
 * ArmesMarkdown.into(el, texto) preenche o elemento.
 */
const MARKDOWN = String.raw`(function(g){"use strict";
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function inl(t){t=esc(t);
t=t.replace(/\x60([^\x60]+)\x60/g,"<code>$1</code>");
t=t.replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>").replace(/(^|[^*])\*([^*]+)\*/g,"$1<em>$2</em>");
t=t.replace(/\[([^\]]+)\]\(((?:https?:\/\/|#)[^)\s]*)\)/g,'<a href="$2" rel="noreferrer">$1</a>');return t;}
function render(src){var L=String(src||"").replace(/\r\n?/g,"\n").split("\n"),out=[],i=0;
while(i<L.length){var l=L[i];
if(/^\x60\x60\x60/.test(l)){var b=[];i++;while(i<L.length&&!/^\x60\x60\x60/.test(L[i]))b.push(L[i++]);i++;out.push("<pre><code>"+esc(b.join("\n"))+"</code></pre>");continue;}
var h=l.match(/^(#{1,4})\s+(.*)$/);if(h){out.push("<h"+h[1].length+">"+inl(h[2])+"</h"+h[1].length+">");i++;continue;}
if(/^\s*[-*]\s+/.test(l)){var u=[];while(i<L.length&&/^\s*[-*]\s+/.test(L[i]))u.push("<li>"+inl(L[i++].replace(/^\s*[-*]\s+/,""))+"</li>");out.push("<ul>"+u.join("")+"</ul>");continue;}
if(/^\s*\d+[.)]\s+/.test(l)){var o=[];while(i<L.length&&/^\s*\d+[.)]\s+/.test(L[i]))o.push("<li>"+inl(L[i++].replace(/^\s*\d+[.)]\s+/,""))+"</li>");out.push("<ol>"+o.join("")+"</ol>");continue;}
if(/^>\s?/.test(l)){var q=[];while(i<L.length&&/^>\s?/.test(L[i]))q.push(inl(L[i++].replace(/^>\s?/,"")));out.push("<blockquote>"+q.join("<br>")+"</blockquote>");continue;}
if(/^\|.*\|\s*$/.test(l)&&i+1<L.length&&/^\|[\s:|-]+\|\s*$/.test(L[i+1])){var cel=function(x){return x.trim().replace(/^\||\|$/g,"").split("|").map(function(c){return c.trim();});};
var hd=cel(l),rows=[];i+=2;while(i<L.length&&/^\|.*\|\s*$/.test(L[i]))rows.push(cel(L[i++]));
out.push("<table><thead><tr>"+hd.map(function(c){return"<th>"+inl(c)+"</th>";}).join("")+"</tr></thead><tbody>"+rows.map(function(r){return"<tr>"+r.map(function(c){return"<td>"+inl(c)+"</td>";}).join("")+"</tr>";}).join("")+"</tbody></table>");continue;}
if(!l.trim()){i++;continue;}
var p=[];while(i<L.length&&L[i].trim()&&!/^(#{1,4}\s|\x60\x60\x60|\s*[-*]\s|\s*\d+[.)]\s|>|\|)/.test(L[i]))p.push(inl(L[i++]));
if(!p.length)p.push(inl(L[i++]));out.push("<p>"+p.join("<br>")+"</p>");}
return out.join("\n");}
g.ArmesMarkdown={render:render,into:function(el,t){el=typeof el==="string"?document.querySelector(el):el;if(el)el.innerHTML=render(t);return el;}};
})(window);
`;

export interface ArtefatoLib {
  nome: string;
  tipo: "js" | "css";
  descricao: string;
  conteudo: string;
}

export const ARTEFATO_LIBS: Record<string, ArtefatoLib> = {
  "estilo.css": { nome: "estilo.css", tipo: "css", descricao: "estilo base (tabela, cartões, tema claro/escuro)", conteudo: ESTILO },
  "graficos.js": { nome: "graficos.js", tipo: "js", descricao: "ArmesGraficos.barras(el, {rotulos, series:[{nome, valores}]}) e .linhas(...)", conteudo: GRAFICOS },
  "markdown.js": { nome: "markdown.js", tipo: "js", descricao: "ArmesMarkdown.render(texto) / .into(el, texto)", conteudo: MARKDOWN },
};

/** `armes:lib/<nome>` → biblioteca (ou undefined). */
export function libDe(ref: string): ArtefatoLib | undefined {
  const m = /^armes:lib\/([a-z0-9.-]+)$/i.exec(ref.trim());
  return m ? ARTEFATO_LIBS[m[1].toLowerCase()] : undefined;
}
