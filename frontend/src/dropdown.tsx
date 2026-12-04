import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Button } from './components/ui/button'

export function Dropdown({label,children,wide=false,closeOnAction=false}:{
  label:ReactNode; children:ReactNode; wide?:boolean; closeOnAction?:boolean
}) {
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const panel=useRef<HTMLDivElement>(null)

  useEffect(()=>{
    const button=trigger.current
    const content=panel.current
    if(!button||!content)return

    function position() {
      if(!button||!content)return
      const anchor=button.getBoundingClientRect()
      const gap=6
      const inset=8
      const viewportWidth=document.documentElement.clientWidth
      const viewportHeight=document.documentElement.clientHeight
      const above=anchor.top-gap-inset
      const below=viewportHeight-anchor.bottom-gap-inset
      const opensUp=below<280&&above>below
      content.style.setProperty('--dropdown-max-height',Math.max(0,opensUp?above:below)+'px')
      content.style.top=opensUp?'auto':Math.max(inset,anchor.bottom+gap)+'px'
      content.style.bottom=opensUp?Math.max(inset,viewportHeight-anchor.top+gap)+'px':'auto'
      const maxWidth=Math.min(wide?720:290,viewportWidth-2*inset)
      const right=Math.max(inset,viewportWidth-anchor.right)
      if(wide||right+maxWidth<=viewportWidth-inset){
        content.style.left='auto'
        content.style.right=Math.min(right,viewportWidth-maxWidth-inset)+'px'
      }else{
        content.style.right='auto'
        content.style.left=inset+'px'
      }
    }

    function reposition() {
      if(content?.matches(':popover-open'))position()
    }

    content.addEventListener('beforetoggle',position)
    window.addEventListener('resize',reposition)
    window.addEventListener('scroll',reposition,true)
    return ()=>{
      content.removeEventListener('beforetoggle',position)
      window.removeEventListener('resize',reposition)
      window.removeEventListener('scroll',reposition,true)
    }
  },[wide])

  return <>
    <Button ref={trigger} type="button" variant="outline" popoverTarget={id}>{label}</Button>
    <div id={id} ref={panel} popover="auto" className={'dropdown-panel'+(wide?' dropdown-wide':'')}
      onClick={event=>{
        if(closeOnAction&&event.target instanceof Element&&event.target.closest('a, button')) {
          event.currentTarget.hidePopover()
        }
      }}>{children}</div>
  </>
}
