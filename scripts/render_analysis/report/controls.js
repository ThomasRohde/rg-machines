/** Measured tests are shared by all film selections. */
function controls(){
  const lab=data.controls
  if(!lab?.plates?.length)return
  $('optics').hidden=false
  $('opticsIntro').textContent=lab.intro
  const show=i=>{
    const v=lab.plates[i]
    $('testCaption').textContent=v.caption
    $('testTitle').textContent=v.title
    $('testChart').replaceChildren()
    $('testChart').classList.toggle('tall',v.height>v.width)
    const image=document.createElement('img')
    image.alt=v.title
    image.width=v.width
    image.height=v.height
    image.src=v.image
    $('testChart').append(image)
    $('testChart').scrollTop=0
    $('testNumber').textContent=String(i+1).padStart(2,'0')+'  /  '+String(lab.plates.length).padStart(2,'0')
    $('readChart').onclick=()=>{
      video.pause()
      $('fullChartTitle').textContent=v.title
      $('fullPlate').replaceChildren(image.cloneNode())
      $('fullChart').showModal()
      $('fullPlate').scrollTo(0,0)
    }
  }
  choices('opticsMenu',lab.plates.map(v=>v.name),0,show)
  show(0)
}
