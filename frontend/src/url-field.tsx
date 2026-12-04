import { ExternalLink } from 'lucide-react'

function webUrl(value:string) {
  try {
    const parsed=new URL(value)
    return /^https?:\/\//i.test(value)&&['http:','https:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password
  } catch {return false}
}

export function UrlInput({id,value,required,help,error,onChange}:{
  id:string;value:string;required?:boolean;help?:string;error?:string;onChange:(value:string)=>void
}) {
  const description=[help?id+'-help':null,error?id+'-error':null].filter(Boolean).join(' ')
  return <>
    <input id={id} type="url" required={required} value={value} maxLength={2083} pattern="[Hh][Tt][Tt][Pp][Ss]?://.+"
      aria-invalid={error?true:undefined} aria-describedby={description||undefined}
      onChange={event=>{
        const next=event.target.value
        event.target.setCustomValidity(next&&!webUrl(next)?'Enter a valid HTTP or HTTPS URL without embedded credentials.':'')
        onChange(next)
      }}/>
    {help&&<small id={id+'-help'}>{help}</small>}
  </>
}

export function DocumentLink({value,label='Open link'}:{value:string|null;label?:string}) {
  if(!value||!webUrl(value))return <>{value||'—'}</>
  return <a className="document-link" href={value} target="_blank" rel="noopener noreferrer" title={value}>
    {label} <ExternalLink size={13} aria-hidden="true"/><span className="sr-only"> (opens in a new tab)</span>
  </a>
}
