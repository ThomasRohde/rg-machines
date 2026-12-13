// A portable viewing copy. Relative media links also work when opened from disk.
export const examples = [
  {
    key:'table', title:'Breakfast Bell', label:'01 / Tabletop', duration:'5 s',
    text:'A glass marble takes two tight turns. Ten tiles tip a lever, sending a wooden striker into a brass bell.',
    beats:[['First turn',.48],['Dominoes',1.60],['Lever',2.01],['Bell',2.16]],
    stills:[['Workbench','build'],['Inspector','inspect'],['Director','watch'],['Strike','strike'],['Wide','wide'],['Phone','phone-watch']],
  },
  {
    key:'room', title:'Across the Room', label:'02 / Room', duration:'27 s',
    text:'Follow a 25 mm marble from a high shelf to a workbench and down to the floor. A swinging gate slows the return journey.',
    beats:[['First drop',7.83],['Swing gate',14.53],['Second drop',15.26],['Dominoes',23.63],['Bell',24.78]],
    stills:[['Workshop','build'],['Inspector','inspect'],['Drop','drop'],['Gate','gate'],['Director','watch'],['Wide','wide'],['Phone','phone-watch']],
  },
  {
    key:'corner', title:'Around the Corner', label:'03 / Built from scratch',
    text:'A separate machine made from the shelf. Its eight tiles sit 35 mm apart. Open the design to change the spacing or use the take to replay the original run.',
    stills:[['Workbench','build']],
  },
]

function section(item,links,films,hosted) {
  const {key,title,label,duration,text,beats,stills}=item
  const film=films[key]
  const link=new URL(links[key],'https://example.invalid/')
  if(!['http:','https:'].includes(link.protocol) || !/^#m=[a-zA-Z0-9_-]+$/.test(link.hash)) throw Error('Missing design link.')
  const destination=hosted ? '../'+link.hash : link.href
  return `<article id="${key}">
    <div class="visual">
      ${film ? `<video aria-label="${title}" src="${film}" poster="${key}-poster.webp" controls playsinline preload="metadata"></video>
      <div class="cues">${beats.map(([name,t])=>`<button data-seek="${t}">${name}</button>`).join('')}
        <button class="speed" aria-pressed="false">¼ speed</button></div>
      <div role="status"></div>`
      : `<a href="corner-build.png"><img alt="Around the Corner on the workbench" src="corner-build.png"></a>`}
    </div>
    <div class="notes">
      <small>${label}${duration ? ' · '+duration : ''}</small>
      <h2>${title}</h2><p>${text}</p>
      <a class="open" href="${destination.replaceAll('&','&amp;').replaceAll('"','&quot;')}" target="_blank" rel="noopener">Open in workshop ↗</a>
      <div class="files">${film?`<a href="${film}" download>Film</a>`:''}
        <a href="${key}.rg.json" download>Design</a><a href="${key}.rgtake" download>Take</a>
      </div>
      <div class="stills"><small>Screen captures</small>
        ${stills.map(([caption,file])=>`<a href="${key}-${file}.png">${caption}</a>`).join(' ')}
      </div>
    </div>
  </article>`
}

export function renderGallery(links,films,{hosted=false}={}) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Workshop films · RG Machines</title>
${hosted ? '<link rel="icon" href="../ball.svg" type="image/svg+xml">' : ''}
<style>
*{box-sizing:border-box}
:root{color:#2d2117;background:#f9f4ea;font:16px/1.5 system-ui,sans-serif;--line:#d6cab7;--green:#205b34}
body{max-width:1640px;margin:auto;padding:0 clamp(16px,5vw,86px)}
header,nav,.cues,.files,.stills{display:flex;align-items:center;gap:12px 21px;flex-wrap:wrap}
header{padding:24px 0;border-bottom:1px solid var(--line);justify-content:space-between}
h1,h2{font:normal clamp(32px,3vw,60px)/1.07 Georgia,serif;letter-spacing:-.04em;margin:12px 0}
h1{display:flex;gap:20px;align-items:center;font-size:26px;margin:0}
svg{width:44px}
nav,a,.files,button{font-size:14px;font-weight:550}
a,button{color:var(--green);text-underline-offset:4px}
button{color:inherit;background:transparent;border:none;padding:7px 0;cursor:pointer}
a:hover,button:hover{color:#914915;text-decoration:underline}
article{display:grid;grid-template-columns: minmax(0,2.4fr) minmax(284px,1fr);gap:clamp(24px,4vw,82px);padding:clamp(28px,4vw,78px) 0;border-bottom:1px solid var(--line);align-items:center}
p{color:#604f3f;margin:18px 0 23px;max-width:37ch;text-wrap:pretty}
small{font:650 11px/1.4 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.13em;color:#84623e}
img,video{display:block;width:100%;aspect-ratio:16/9;background:#291c14;border-radius:6px;box-shadow:0 6px 21px #46280e1f}
.cues{margin-top:11px;gap:3px 20px}
.speed{margin-left:auto;background:#ede2d1;border-radius:24px;padding:8px 16px}
.speed[aria-pressed=true]{background:var(--green);color:white}
.visual [role=status]{font-size:14px;color:#604f3f}
.open{display:inline-block;background:var(--green);color:#fffdf6;padding:10px 17px;border-radius:6px;text-decoration:none}
.open:hover{background:#183920;color:white}
.files{margin:18px 0}
.stills{border-top:1px solid var(--line);padding-top:17px;gap:5px 16px}
.stills small{width:100%;margin-bottom:3px}
footer{padding:30px 0 50px;color:#604f3f;font-size:14px;max-width:85ch}
@media(max-width:900px){article{grid-template-columns:1fr}p{max-width:64ch}.cues{gap:4px 15px}header{padding:16px 0}.visual{min-width:0}}
@media(max-width:460px){.speed{margin-left:0}.cues{gap:3px 13px}.cues button,nav a{font-size:13px}}
</style></head>
<body>
<header><h1><svg viewBox="0 0 48 34" stroke="currentColor" fill="none" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><circle cx="19" cy="14" r="8.6"/><path d="M3 29L45 20.5"/></svg>Workshop films</h1>
<nav>${hosted ? '<a href="../">Workshop</a>' : ''}<a href="#table">Tabletop</a><a href="#room">Room</a><a href="#corner">From scratch</a></nav></header>
<main>${examples.map(item=>section(item,links,films,hosted)).join('\n')}</main>
<footer>${hosted ? 'Open any example in the workshop to edit it and run a new simulation.' : 'These films and screenshots play locally. To open an editable design, start the workshop on the same address used to capture it.'} Use the project menu to open a downloaded design or take. A take includes recorded poses and contacts.</footer>
<script>
if(location.protocol==='http:' || location.protocol==='https:') {
  for (const link of document.querySelectorAll('a.open')) link.href='../'+link.hash
}
function metadata(video) {
  if(video.readyState>=1) return Promise.resolve()
  return new Promise((resolve,reject)=>{
    const done=()=>{
      video.removeEventListener('loadedmetadata',done)
      video.removeEventListener('error',done)
      if(video.error) reject(video.error)
      else resolve()
    }
    if(video.error) return done()
    video.addEventListener('loadedmetadata',done)
    video.addEventListener('error',done)
    video.preload='auto'
  })
}
for(const item of document.querySelectorAll('article')) {
  const video=item.querySelector('video')
  if(!video) continue
  const status=item.querySelector('[role=status]')
  // Some static servers ignore Range. Use an in-memory copy only when a
  // viewer actually requests a cue that native playback cannot reach.
  let loading, requested
  async function prepareSeek() {
    await metadata(video)
    if(video.seekable.length && video.seekable.end(0)>=requested) return
    status.textContent='Loading the film for seeking…'
    const response=await fetch(video.src)
    if(!response.ok) throw Error('Film unavailable')
    const file=await response.blob()
    video.defaultPlaybackRate=video.playbackRate
    video.src=URL.createObjectURL(file)
    await metadata(video)
  }
  for(const button of item.querySelectorAll('[data-seek]')){
    button.onclick=async()=>{
      requested=Number(button.dataset.seek)
      if(loading) return
      video.pause()
      loading=true
      try {
        await prepareSeek()
        video.currentTime=requested
        status.textContent=''
      } catch {
        status.textContent='Could not jump to this moment. Download the film to watch it offline.'
      } finally { loading=false }
    }
  }
  const speed=item.querySelector('.speed')
  speed.onclick=()=>{video.playbackRate=video.playbackRate===.25?1:.25}
  video.onratechange=()=>speed.setAttribute('aria-pressed',String(video.playbackRate===.25))
  video.onplay=()=>{for(const other of document.querySelectorAll('video'))if(other!==video)other.pause()}
}
</script>
</body></html>\n`
}
