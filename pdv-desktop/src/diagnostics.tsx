import React from 'react'
type EventKind='window_error'|'promise_rejection'|'react_error'
function report(kind:EventKind,error:unknown){
 const id=globalThis.crypto?.randomUUID?.()
 const e=error as {name?:unknown;stack?:unknown}|undefined
 const m=typeof e?.stack==='string'?e.stack.match(/\/(assets)\/([a-zA-Z0-9_.-]+\.js):(\d+):(\d+)/):null
 const frame=m?m[1]+'/'+m[2]+':'+m[3]+':'+m[4]:undefined
 const errorType=typeof e?.name==='string'&&/^[A-Za-z][A-Za-z0-9]{0,49}$/.test(e.name)?e.name:'Error'
 try{(window.fofuxos as unknown as {diagnostic?:(v:unknown)=>void})?.diagnostic?.({kind,ref:id,frame,errorType})}catch{/* no secondary failure */}
 return id
}
export function startDiagnostics(){
 addEventListener('error',e=>report('window_error',e.error))
 addEventListener('unhandledrejection',e=>report('promise_rejection',e.reason))
}
export class DiagnosticBoundary extends React.Component<{children:React.ReactNode},{failed:boolean;ref?:string}>{
 state:{failed:boolean;ref?:string}={failed:false}
 static getDerivedStateFromError(){return {failed:true}}
 componentDidCatch(error:Error){this.setState({ref:report('react_error',error)})}
 render(){return this.state.failed?<main style={{height:'100vh',display:'grid',placeItems:'center',padding:24,background:'#132131',color:'#f1f6fa'}}><section><h1>O PDV encontrou um erro.</h1><p>Confira se a última operação foi registrada antes de repetir a venda ou pagamento.</p>{this.state.ref&&<p>Referência: {this.state.ref}</p>}<button onClick={()=>location.reload()}>Recarregar PDV</button></section></main>:this.props.children}
}
