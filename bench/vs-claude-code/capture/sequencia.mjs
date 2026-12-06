import fs from 'fs';
for (const t of ['h2','h6','h9']) {
  const d = `/tmp/cap/runs/${t}-haiku/`; const L = fs.readFileSync(d+'stream.jsonl','utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l));
  console.log('\n=====', t, JSON.parse(fs.readFileSync(d+'nota.json','utf8')));
  const res = L.find(x=>x.type==='result'); if (res) console.log('turns',res.num_turns,'cost',res.total_cost_usd,'dur',res.duration_ms,'usage',JSON.stringify(res.usage).slice(0,300));
  let i=0, thinking=0;
  for (const m of L) if (m.type==='assistant') { i++; for (const c of m.message.content) {
    if (c.type==='tool_use') { const inp=c.input; const s=c.name==='Bash'?inp.command.replace(/\s+/g,' ').slice(0,140):c.name==='Write'?`${inp.file_path} (${inp.content.length}c)`:c.name==='Edit'?`${inp.file_path} -${(inp.old_string||'').length}+${(inp.new_string||'').length}`:JSON.stringify(inp).slice(0,100); console.log(`#${i} ${c.name}: ${s}`); }
    else if (c.type==='text') console.log(`#${i} TEXT: ${c.text.replace(/\s+/g,' ').slice(0,160)}`);
    else if (c.type==='thinking') thinking++; } }
  console.log('thinking blocks', thinking);
}
