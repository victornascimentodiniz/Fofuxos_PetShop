const screens = new Set(['login','produtos','estoque','compras','insumos','clientes','servicos','relatorios','controle-caixas','vendas','financeiro','categorias','marcas','grupos-atendimento','usuarios','perfis','configuracoes','auditoria','fornecedores'])
export function reportDiagnostic(kind:'window_error'|'promise_rejection'|'react_error'|'api_network',error?:unknown){
  const id=globalThis.crypto?.randomUUID?.()
  const candidate = location.pathname.split('/')[1] || 'dashboard'
  const screen = screens.has(candidate) ? candidate : 'other'
  const e = error as {name?:unknown;stack?:unknown} | undefined
  const match=typeof e?.stack==='string'?e.stack.match(/\/(assets)\/([A-Za-z0-9_.-]+\.js):(\d+):(\d+)/):null
  const frame=match?match[1]+'/'+match[2]+':'+match[3]+':'+match[4]:undefined
  const errorType=typeof e?.name==='string'&&/^[A-Za-z][A-Za-z0-9]{0,49}$/.test(e.name)?e.name:'Error'
  if(import.meta.env.PROD){
    try {
      const data=JSON.stringify({kind,ref:id,screen,frame,errorType})
      void fetch('/__fofuxos/diagnostics',{method:'POST',headers:{'Content-Type':'application/json'},body:data,keepalive:true}).catch(()=>{})
    }catch{/* Do not cause another exception while reporting. */}
  }
  return id
}
export function startDiagnostics(){
  addEventListener('error',event=>reportDiagnostic('window_error',event.error))
  addEventListener('unhandledrejection',event=>reportDiagnostic('promise_rejection',event.reason))
}
