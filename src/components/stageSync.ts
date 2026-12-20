export const STAGE_CHANNEL = 'nc-djay-stage-v1'

export interface StageLyricLine {
  time: number
  text: string
  syllables?: Array<{ time: number; text: string }>
}

export interface StagePayload {
  lines: StageLyricLine[]
  currentLine: number
  playing: boolean
  mediaSrc?: string | null
  mediaTime?: number
  vocalReduction?: boolean
  keyShift?: number
}

export function openStageDisplay(): Window | null {
  const popup = window.open('', 'nc-djay-stage-display', 'popup,width=1280,height=720')
  if (!popup) return null
  popup.document.open()
  popup.document.write(`<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NC Djay Pro · Schermo TV</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;overflow:hidden;background:radial-gradient(ellipse at 50% 110%,#163052 0,transparent 58%),#08090d;color:#fff;font:700 clamp(24px,5vw,68px)/1.35 system-ui,sans-serif}
main{position:relative;z-index:1;height:100vh;overflow:auto;display:flex;flex-direction:column;justify-content:flex-start;padding:34vh 10vw;text-align:center;scroll-behavior:smooth}
#stage-video{position:fixed;inset:0;width:100%;height:100%;object-fit:contain;background:#08090d}
.line{padding:.2em 0;color:#778197;transition:color .25s,transform .25s,text-shadow .25s,opacity .25s}.line.past{opacity:.48}.line.future{opacity:.76}.line.active{color:#fff;opacity:1;transform:scale(1.04);text-shadow:0 0 30px #4ba8ff}.syllable.sung{color:#4ba8ff;text-shadow:0 0 18px #238bff}
.brand{position:fixed;bottom:18px;left:0;right:0;color:#566071;font:600 11px system-ui;letter-spacing:.25em}
.empty{color:#aab2c2;font-size:clamp(20px,3vw,34px);font-weight:500}
</style></head><body><main id="lyrics"><div class="empty">In attesa dei testi Karaoke…</div></main><div class="brand">NC DJAY PRO · LIVE STAGE</div>
<script>
const channel=new BroadcastChannel('${STAGE_CHANNEL}');
let stageVideo=null;
let lastCurrentLine=-2;
channel.onmessage=({data})=>{if(!data||!Array.isArray(data.lines))return;const root=document.getElementById('lyrics');if(data.mediaSrc){if(!stageVideo){stageVideo=document.createElement('video');stageVideo.id='stage-video';stageVideo.muted=true;stageVideo.playsInline=true;document.body.prepend(stageVideo)}if(stageVideo.src!==data.mediaSrc)stageVideo.src=data.mediaSrc;if(Number.isFinite(data.mediaTime)&&Math.abs(stageVideo.currentTime-data.mediaTime)>.45)stageVideo.currentTime=data.mediaTime;if(data.playing&&stageVideo.paused)stageVideo.play().catch(()=>{});else if(!data.playing&&!stageVideo.paused)stageVideo.pause()}else if(stageVideo){stageVideo.pause();stageVideo.remove();stageVideo=null}root.replaceChildren();if(!data.lines.length){const empty=document.createElement('div');empty.className='empty';empty.textContent='In attesa dei testi Karaoke…';root.append(empty);lastCurrentLine=-2;return}for(let index=0;index<data.lines.length;index++){const line=data.lines[index];const row=document.createElement('div');row.className='line '+(index===data.currentLine?'active':index<data.currentLine?'past':'future');if(line.syllables){for(const syllable of line.syllables){const span=document.createElement('span');span.className='syllable'+(syllable.time<=Number(data.mediaTime||0)?' sung':'');span.textContent=syllable.text;row.append(span)}}else row.textContent=line.text;root.append(row)}if(data.currentLine!==lastCurrentLine){const active=root.children[data.currentLine];if(active instanceof HTMLElement)active.scrollIntoView({block:'center',behavior:'smooth'});lastCurrentLine=data.currentLine}};
channel.postMessage({type:'request'});
window.addEventListener('beforeunload',()=>channel.close());
</script></body></html>`)
  popup.document.close()
  popup.focus()
  return popup
}
