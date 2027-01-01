import { Component, type ReactNode } from 'react'
import { reportDiagnostic } from './services/diagnostics'
export default class DiagnosticBoundary extends Component<{children:ReactNode},{failed:boolean;ref?:string}>{
  state:{failed:boolean;ref?:string}={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(error:Error){this.setState({ref:reportDiagnostic('react_error',error)})}
  render(){return this.state.failed?<main style={{minHeight:'100vh',display:'grid',placeItems:'center',padding:24,background:'#132131',color:'#f1f6fa'}}><section style={{maxWidth:500}}><h1>Não foi possível exibir esta tela.</h1><p>Se estava registrando uma operação, confira se foi salva antes de tentar novamente.</p>{this.state.ref&&<p>Referência: {this.state.ref}</p>}<button style={{padding:12,borderRadius:8,background:'#a84378',color:'#fff'}} onClick={()=>location.reload()}>Recarregar sistema</button></section></main>:this.props.children}
}
