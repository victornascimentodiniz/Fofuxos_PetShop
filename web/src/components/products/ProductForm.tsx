import { balanceLabel, formatAmount, packageEquivalent, packageFactor } from '../../utils/supply-packages'

import { useState } from 'react'
import { usePermissions } from '../../hooks/usePermissions'
import { catalogService } from '../../services/catalog.service'
import type { CatalogType } from '../../types/catalog'
import ModalPortal from '../layout/ModalPortal'
import type { FormEvent } from 'react'

import {
  Package,
  Barcode,
  ShoppingCart,
  Warehouse,
  ClipboardList,
  X,
  Check,
  Info,
  AlertCircle,
  LoaderCircle,
  Scale,
  Boxes,
  Scissors,
  Plus,
} from 'lucide-react'

import type {
  Product,
  ProductInput,
  ProductOptions,
  ProductOption,
  ProductSaleType,
} from '../../types/product'

import {
  getApiError,
} from '../../services/management.service'

interface ProductFormProps {
  product?: Product | null
  options: ProductOptions

  canViewCost: boolean
  canChangePrice: boolean

  onClose: () => void

  onSave: (data: ProductInput) => Promise<void>
  onCatalogCreated?: (type: CatalogType, item: ProductOption) => void
}

function decimal(value: string) {
  return value.trim().replace(',', '.')
}

function money(value: number) {
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

export default function ProductForm({
  product,
  options,
  canViewCost,
  canChangePrice,
  onClose,
  onSave,
  onCatalogCreated,
}: ProductFormProps) {
  const editing = Boolean(product)
  const { hasPermission } = usePermissions()
  const [catalogType, setCatalogType] = useState<CatalogType | null>(null)
  const [catalogName, setCatalogName] = useState('')
  const [catalogDescription, setCatalogDescription] = useState('')
  const [catalogSaving, setCatalogSaving] = useState(false)
  const [catalogError, setCatalogError] = useState('')
  const [created, setCreated] = useState<Record<CatalogType, ProductOption[]>>({ categories: [], brands: [] })

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const [form, setForm] = useState({
    name: product?.name ?? '',
    barcode: product?.barcode ?? '',
    description: product?.description ?? '',

    categoryId: product?.categoryId ?? '',
    brandId: product?.brandId ?? '',

    saleType: product?.saleType ?? 'UNIT',
    usageType: product?.usageType ?? 'RETAIL',
    supplyUnit: (product?.unit === 'UN' ? 'UN' : product?.unit === 'ML' ? 'ML' : 'L') as 'UN' | 'L' | 'ML',
    volumeFormat: (product?.packageVolumeMl && Number(product.packageVolumeMl) < 1000 ? 'ML' : 'L') as 'L' | 'ML',
    volumeValue: product?.packageVolumeMl ? (Number(product.packageVolumeMl) < 1000 ? String(Number(product.packageVolumeMl)) : String(Number(product.packageVolumeMl)/1000)) : '5',
    packageCost: product?.usageType === 'INTERNAL'
      ? (Number(product?.costPrice ?? 0) * (Number(product?.packageVolumeMl ?? 1000) / (product?.unit === 'L' ? 1000 : 1))).toFixed(2).replace('.', ',')
      : '0,00',

    costPrice: product?.costPrice ?? '0,00',
    salePrice: product?.salePrice ?? '0,00',

    controlStock: product?.controlStock ?? true,
    isService: product?.isService ?? false,

    minStock: product?.usageType==='INTERNAL' && product.packageVolumeMl && product.unit!=='UN' ? String(Number(packageEquivalent(product.minStock,product).toFixed(8))) : product?.minStock ?? '0',
    maxStock: product?.usageType==='INTERNAL' && product.packageVolumeMl && product.unit!=='UN' && product.maxStock!=null ? String(Number(packageEquivalent(product.maxStock,product).toFixed(8))) : product?.maxStock ?? '',

    location: product?.location ?? '',
    observations: product?.observations ?? '',
  })

  function update<K extends keyof typeof form>(
    field: K,
    value: (typeof form)[K],
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }))
  }

  const cost =
    Number(decimal(form.costPrice)) || 0

  const price =
    Number(decimal(form.salePrice)) || 0

  const grossProfit = price - cost

  const margin =
    price > 0
      ? (grossProfit / price) * 100
      : 0

  const markup =
    cost > 0
      ? (grossProfit / cost) * 100
      : 0

  const internal = form.usageType === 'INTERNAL'
  const weight = !internal && !form.isService && form.saleType === 'WEIGHT'
  const liquidInternal = internal && form.supplyUnit !== 'UN'
  const supplyUnitLabel = form.supplyUnit === 'UN' ? 'Unidade (UN)' : 'Embalagem (UN)'
  const enteredVolume = Number(decimal(form.volumeValue))
  const volumeMl = enteredVolume * (form.volumeFormat === 'L' ? 1000 : 1)
  const packaging = {unit:form.supplyUnit, usageType: 'INTERNAL', packageVolumeMl: String(volumeMl)}
  const factor = packageFactor(packaging)
  const packagePrice = Number(decimal(form.packageCost))
  function orderedOptions(type: CatalogType) {
    return [...new Map([...options[type], ...created[type]].map(item => [item.id, item])).values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  }
  function openCatalog(type: CatalogType) {
    if (saving || catalogSaving || !hasPermission(`${type}.create`)) return
    setCatalogType(type); setCatalogName(''); setCatalogDescription(''); setCatalogError('')
  }
  function closeCatalog() {
    if (catalogSaving) return
    setCatalogType(null); setCatalogError('')
  }
  async function saveCatalog() {
    const type = catalogType
    const name = catalogName.trim()
    if (!type || saving || catalogSaving || !hasPermission(`${type}.create`)) return
    if (name.length < 2 || name.length > 100) { setCatalogError('Informe um nome de 2 a 100 caracteres.'); return }
    setCatalogSaving(true); setCatalogError('')
    try {
      const result = await catalogService.create(type, { name, description: catalogDescription.trim() || null })
      const item = { id: result.id, name: result.name }
      if (!item.id || !item.name) throw new Error('Resposta inválida do cadastro.')
      setCreated(old => ({ ...old, [type]: [...old[type], item] }))
      update(type === 'categories' ? 'categoryId' : 'brandId', item.id)
      onCatalogCreated?.(type, item)
      setCatalogType(null); setCatalogName(''); setCatalogDescription('')
    } catch (err) { setCatalogError(getApiError(err)) }
    finally { setCatalogSaving(false) }
  }

  // Preserva categoria ou marca inativa
  // durante a edição de produtos inativos.

  const categories = orderedOptions('categories')

  if (
    product &&
    !categories.some(
      (item) => item.id === product.categoryId,
    )
  ) {
    categories.push({
      id: product.category.id,
      name: `${product.category.name} (inativa)`,
    })
  }

  const brands = orderedOptions('brands')

  if (
    product?.brand &&
    !brands.some(
      (item) => item.id === product.brandId,
    )
  ) {
    brands.push({
      id: product.brand.id,
      name: `${product.brand.name} (inativa)`,
    })
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()

    if (saving || catalogSaving || catalogType) return

    setError('')

    if (form.name.trim().length < 2) {
      setError('Informe o nome do produto.')
      return
    }

    if (!form.categoryId) {
      setError('Selecione uma categoria.')
      return
    }

    const salePrice = decimal(form.salePrice)
    const costPrice = decimal(form.costPrice)

    const minInput = decimal(form.minStock || '0')
    const maxInput = decimal(form.maxStock) || null
    const minStock = liquidInternal ? (Number(minInput)*factor).toFixed(3) : minInput
    const maxStock = maxInput === null ? null : liquidInternal ? (Number(maxInput)*factor).toFixed(3) : maxInput

    if (
      !internal && !form.isService &&
      (!editing || canChangePrice) &&
      (
        !/^\d{1,12}(\.\d{1,2})?$/.test(salePrice) ||
        Number(salePrice) <= 0
      )
    ) {
      setError(
        'Informe um preço de venda válido e maior que zero.',
      )
      return
    }

    if (
      canViewCost && !liquidInternal &&
      !/^\d{1,10}(\.\d{1,4})?$/.test(costPrice)
    ) {
      setError('Informe um preço de custo válido.')
      return
    }

    if (liquidInternal && (!/^\d{1,8}(\.\d{1,6})?$/.test(decimal(form.volumeValue)) || !Number.isFinite(volumeMl) || volumeMl <= 0 || volumeMl>99999999999.999 || Math.abs(volumeMl-Math.round(volumeMl*(form.supplyUnit==='L'?1:1000))/(form.supplyUnit==='L'?1:1000))>1e-7)) {
      setError('Informe o volume válido da embalagem. Para novos líquidos, use mililitros inteiros (ex.: 0,5 L = 500 mL).'); return
    }
    if (liquidInternal && (!/^\d{1,11}(\.\d{1,8})?$/.test(minInput) || (maxInput!==null && !/^\d{1,11}(\.\d{1,8})?$/.test(maxInput)))) {
      setError('Informe limites de estoque válidos em embalagens.'); return
    }

    const stockPattern = liquidInternal || weight
      ? /^\d{1,11}(\.\d{1,3})?$/
      : /^\d{1,11}(\.0{1,3})?$/

    if (
      !stockPattern.test(minStock) ||
      (
        maxStock !== null &&
        !stockPattern.test(maxStock)
      )
    ) {
      setError(
        liquidInternal || weight
          ? 'Informe quantidades válidas com até três casas decimais.'
          : 'Produtos controlados por unidade exigem quantidades inteiras.',
      )

      return
    }

    if (
      maxStock !== null &&
      Number(maxStock) < Number(minStock)
    ) {
      setError(
        'O estoque máximo não pode ser menor que o mínimo.',
      )
      return
    }

    const payload: ProductInput = {
      name: form.name.trim(),

      barcode: form.barcode.trim() || null,

      description:
        form.description.trim() || null,

      categoryId: form.categoryId,

      brandId: form.brandId || null,

      isService: form.isService,
      usageType: form.usageType,
      packageVolumeMl: liquidInternal ? volumeMl.toFixed(3) : null,
      controlStock: form.isService ? false : internal ? true : form.controlStock,

      minStock: form.isService ? '0' : minStock,

      maxStock: form.isService ? null : maxStock,

      location: (!form.controlStock || form.isService) ? null : (form.location.trim() || null),

      observations:
        form.observations.trim() || null,
    }

    // Não tentar alterar a unidade de um
    // produto que já está cadastrado.

    if (!editing) {
      payload.saleType = form.isService || internal ? 'UNIT' : form.saleType

      payload.unit = internal ? form.supplyUnit : form.isService ? 'UN' : (weight ? 'KG' : 'UN')
    }

    if (canViewCost) {
      if (liquidInternal) {
        const volume = volumeMl
        const price = Number(decimal(form.packageCost))
        if (!Number.isFinite(volume) || volume <= 0 || !/^\d{1,10}(\.\d{1,4})?$/.test(decimal(form.packageCost)) || !Number.isFinite(price) || price < 0) {
          setError('Informe o volume da embalagem e o custo de compra validos.')
          return
        }
        // O banco registra custo por unidade de estoque L ou ML, nao o custo total do galao.
        const unitCost = price / (volume / (form.supplyUnit === 'L' ? 1000 : 1))
        if (unitCost >= 10000000000) { setError('Custo proporcional acima do limite.'); return }
        const unchanged = editing && product?.costPrice !== undefined && Number(product.packageVolumeMl)===volume
          && Number(form.packageCost.replace(',','.'))===Number((Number(product.costPrice)*factor).toFixed(2))
        if (!unchanged) payload.costPrice = unitCost.toFixed(10)
      } else {
        payload.costPrice = costPrice
      }
    }

    if (canChangePrice) {
      payload.salePrice = form.isService || internal ? '0.00' : salePrice
    }

    setSaving(true)

    try {
      await onSave(payload)
    } catch (error) {
      setError(getApiError(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalPortal scope="products-page catalog-page" priority="child">
    <div className="product-modal-overlay products-page">

      <section
        className="product-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-form-title"
      >

        {/* CABECALHO */}

        <header className="product-modal-header">

          <div className="product-modal-icon">
            <Package size={27} />
          </div>

          <div className="product-modal-heading">

            <h2 id="product-form-title">
              {editing
                ? 'Editar produto'
                : 'Novo produto'}
            </h2>

            <p>
              {editing
                ? `Código ${product?.formattedCode}`
                : 'Preencha as informações do produto.'}
            </p>

          </div>

          <button
            type="button"
            className="product-icon-button"
            onClick={onClose}
            disabled={saving || catalogSaving}
            aria-label="Fechar formulário"
          >
            <X size={23} />
          </button>

        </header>

        <form onSubmit={handleSubmit}>

          <div className="product-modal-body">

            {error && (
              <div
                className="catalog-alert catalog-alert-error"
                role="alert"
              >
                <AlertCircle size={20} />
                <span>{error}</span>
              </div>
            )}

            <fieldset disabled={saving}>

              {/* IDENTIFICACAO */}

              <section className="product-form-section">

                <div className="product-section-title">
                  <Barcode size={21} />

                  <div>
                    <h3>Identificação</h3>
                    <p>
                      Informações principais do produto.
                    </p>
                  </div>
                </div>

                <div className="product-form-grid">

                  <label className="product-field">
                    Código interno

                    <input
                      value={
                        product?.formattedCode ??
                        'Gerado automaticamente'
                      }
                      readOnly
                      disabled
                    />
                  </label>

                  <label className="product-field">
                    Código de barras

                    <input
                      value={form.barcode}
                      onChange={(event) =>
                        update(
                          'barcode',
                          event.target.value,
                        )
                      }
                      placeholder="Digite ou utilize o leitor"
                      maxLength={50}
                    />
                  </label>

                  <label className="product-field product-field-full">
                    Nome do produto *

                    <input
                      value={form.name}
                      onChange={(event) =>
                        update(
                          'name',
                          event.target.value,
                        )
                      }
                      placeholder="Ex.: Ração Golden Adultos"
                      maxLength={150}
                      minLength={2}
                      autoFocus
                      required
                    />
                  </label>

                  <div className="product-field">
                    <div className="product-catalog-heading"><label htmlFor="product-category-id">Categoria *</label>{hasPermission('categories.create') && <button type="button" className="product-catalog-add" disabled={catalogSaving || !!catalogType} onClick={()=>openCatalog('categories')}><Plus size={15}/> Nova categoria</button>}</div>

                    <select id="product-category-id"
                      value={form.categoryId}
                      onChange={(event) =>
                        update(
                          'categoryId',
                          event.target.value,
                        )
                      }
                      required
                    >
                      <option value="">
                        Selecione uma categoria
                      </option>

                      {categories.map((item) => (
                        <option
                          key={item.id}
                          value={item.id}
                        >
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="product-field">
                    <div className="product-catalog-heading"><label htmlFor="product-brand-id">Marca</label>{hasPermission('brands.create') && <button type="button" className="product-catalog-add" disabled={catalogSaving || !!catalogType} onClick={()=>openCatalog('brands')}><Plus size={15}/> Nova marca</button>}</div>

                    <select id="product-brand-id"
                      value={form.brandId}
                      onChange={(event) =>
                        update(
                          'brandId',
                          event.target.value,
                        )
                      }
                    >
                      <option value="">
                        Sem marca
                      </option>

                      {brands.map((item) => (
                        <option
                          key={item.id}
                          value={item.id}
                        >
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {catalogType && <section className="product-inline-catalog product-field-full" aria-label={catalogType==='categories'?'Nova categoria':'Nova marca'}>
                    <div className="product-inline-heading"><strong>{catalogType==='categories'?'Cadastrar categoria':'Cadastrar marca'}</strong><button type="button" className="product-icon-button" aria-label="Cancelar cadastro rápido" disabled={catalogSaving} onClick={closeCatalog}><X size={18}/></button></div>
                    {catalogError && <p className="catalog-alert catalog-alert-error" role="alert">{catalogError}</p>}
                    <label className="product-field">Nome *
                      <input autoFocus maxLength={100} value={catalogName} disabled={catalogSaving} placeholder={catalogType==='categories'?'Ex.: Acessórios':'Ex.: Marca do fabricante'} onChange={e=>setCatalogName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void saveCatalog()}}}/>
                    </label>
                    <label className="product-field">Descrição (opcional)
                      <textarea rows={2} maxLength={1000} value={catalogDescription} disabled={catalogSaving} onChange={e=>setCatalogDescription(e.target.value)}/>
                    </label>
                    <div className="product-inline-actions"><button type="button" className="catalog-button catalog-button-secondary" disabled={catalogSaving} onClick={closeCatalog}>Cancelar</button><button type="button" className="catalog-button catalog-button-primary" disabled={catalogSaving||catalogName.trim().length<2} onClick={()=>void saveCatalog()}>{catalogSaving?<LoaderCircle size={17} className="catalog-spin"/>:<Check size={17}/>} {catalogSaving?'Salvando...':'Cadastrar e selecionar'}</button></div>
                  </section>}

                  <label className="product-field product-field-full">
                    Descrição complementar

                    <textarea
                      value={form.description}
                      onChange={(event) =>
                        update(
                          'description',
                          event.target.value,
                        )
                      }
                      placeholder="Informações adicionais do produto"
                      maxLength={2000}
                      rows={3}
                    />
                  </label>

                </div>

              </section>

              {/* TIPO DE CADASTRO */}
              <section className="product-form-section">
                <div className="product-section-title">
                  <Scissors size={21} />
                  <div>
                    <h3>O que você está cadastrando?</h3>
                    <p>Os campos se adaptam ao tipo selecionado.</p>
                  </div>
                </div>
                <div className="product-sale-options">
                  <button type="button" className={!form.isService && !internal ? 'product-sale-option selected' : 'product-sale-option'}
                    aria-pressed={!form.isService && !internal}
                    disabled={saving || (editing && (product?.usageType === "INTERNAL" || Number(product?.currentStock ?? 0) !== 0))}
                    onClick={() => setForm(current => ({...current, isService: false, usageType: 'RETAIL'}))}>
                    <Package size={24}/><div><strong>Produto</strong><small>Mercadoria, com ou sem controle de estoque</small></div>
                  </button>
                  <button type="button" className={form.isService ? 'product-sale-option selected' : 'product-sale-option'}
                    aria-pressed={form.isService}
                    disabled={saving || (editing && (product?.usageType === "INTERNAL" || Number(product?.currentStock ?? 0) !== 0 || product?.saleType !== 'UNIT'))}
                    onClick={() => setForm(current => ({...current, usageType: 'RETAIL', isService: true, controlStock: false, saleType: 'UNIT', salePrice: '0', minStock: '0', maxStock: '', location: ''}))}>
                    <Scissors size={24}/><div><strong>Serviço</strong><small>Banho, tosa e adicionais, preço por porte</small></div>
                  </button>
                  <button type="button" className={internal ? 'product-sale-option selected' : 'product-sale-option'}
                    aria-pressed={internal} disabled={saving || (editing && product?.usageType !== 'INTERNAL')}
                    onClick={() => setForm(current => ({...current, usageType: 'INTERNAL', isService: false, controlStock: true, saleType: 'UNIT', salePrice: '0,00'}))}>
                    <Warehouse size={24}/><div><strong>Insumo interno</strong><small>Shampoo, acessórios e materiais de uso interno. Sem preço de venda.</small></div>
                  </button>
                </div>
                {form.isService && <div className="product-help"><Info size={16}/>
                  Não precisa informar um preço fixo ou prateleira. Após salvar, abra <strong>Atendimentos → Banho e Tosa → Montagem de serviços</strong> para definir os valores de cães e gatos por porte.
                </div>}
              </section>

              {internal && <section className="product-form-section">
                <div className="product-section-title"><Warehouse size={21}/><div>
                  <h3>Produto de uso e consumo</h3><p>Sem preço de venda. Registre compras e estoque por unidade ou embalagem.</p>
                </div></div>
                <div className="product-form-grid">
                  <label className="product-field">Forma de controle
                    <select value={form.supplyUnit==='UN'?'UN':'LIQUID'} disabled={editing || saving}
                      onChange={e => update('supplyUnit', e.target.value==='UN'?'UN':'L')}>
                      <option value="UN">Unidade / peça (acessórios)</option>
                      <option value="LIQUID">Embalagem com líquido (galão / frasco)</option>
                    </select>
                  </label>
                  {liquidInternal && <>
                    <label className="product-field">Volume de uma embalagem
                      <input value={form.volumeValue} inputMode="decimal" onFocus={e=>e.currentTarget.select()}
                        onChange={e=>update('volumeValue',e.target.value)} placeholder="Ex.: 20"/>
                    </label>
                    <label className="product-field">Unidade do volume
                      <select value={form.volumeFormat} onChange={e=>{
                        const next=e.target.value as 'L'|'ML'
                        setForm(old=>({...old,volumeFormat:next,volumeValue:Number.isFinite(volumeMl)?String(volumeMl/(next==='L'?1000:1)):''}))
                      }}><option value="L">Litros (L)</option><option value="ML">Mililitros (mL)</option></select>
                    </label>
                  </>}
                  {canViewCost && <label className="product-field">{liquidInternal?'Custo de compra da embalagem (R$)':'Custo por unidade (R$)'}
                    <div className="product-money-input"><span>R$</span>
                      <input value={liquidInternal?form.packageCost:form.costPrice} inputMode="decimal"
                        onFocus={e => e.currentTarget.select()}
                        onChange={e => update(liquidInternal?'packageCost':'costPrice', e.target.value)}/></div>
                  </label>}
                </div>
                <div className="product-help"><Info size={16}/>
                  {liquidInternal ? <>
                    <span><strong>1 embalagem = {formatAmount(Number.isFinite(volumeMl)&&volumeMl>0?volumeMl:0)} mL.</strong>{canViewCost && volumeMl>0 && Number.isFinite(packagePrice) ? <> Custo por litro: {money(packagePrice*1000/volumeMl)} · por 20 mL: {money(packagePrice*20/volumeMl)}.</> : null} Em Estoque e Compras, informe quantas embalagens recebeu. A baixa por banho será em mL, conforme a regra de consumo.</span>
                  </> : 'Registre entrada e saída por peça em Estoque ou Compras. Não aparece no PDV nem utiliza baixa automática por volume.'}
                </div>
              </section>}
              {/* COMERCIALIZACAO */}

              {!form.isService && !internal && <section className="product-form-section">

                <div className="product-section-title">
                  <ShoppingCart size={21} />

                  <div>
                    <h3>Comercialização</h3>
                    <p>Defina preços e forma de venda.</p>
                  </div>
                </div>

                <div className="product-sale-options">

                  {([
                    {
                      value: 'UNIT',
                      title: 'Por unidade',
                      description: 'Produtos inteiros',
                      icon: Boxes,
                    },
                    {
                      value: 'WEIGHT',
                      title: 'Por quilo',
                      description: 'Produtos fracionados',
                      icon: Scale,
                    },
                  ] as const).map((option) => {
                    const Icon = option.icon

                    return (
                      <button
                        key={option.value}
                        type="button"
                        disabled={editing || saving}
                        className={
                          form.saleType === option.value
                            ? 'product-sale-option selected'
                            : 'product-sale-option'
                        }
                        aria-pressed={
                          form.saleType === option.value
                        }
                        onClick={() =>
                          update(
                            'saleType',
                            option.value as ProductSaleType,
                          )
                        }
                      >
                        <Icon size={25} />

                        <div>
                          <strong>{option.title}</strong>
                          <small>{option.description}</small>
                        </div>

                        {form.saleType === option.value && (
                          <Check size={18} />
                        )}
                      </button>
                    )
                  })}

                </div>

                {editing && (
                  <div className="product-help">
                    <Info size={16} />
                    O tipo de venda não pode ser alterado
                    depois do cadastro.
                  </div>
                )}

                <div className="product-form-grid">

                  {canViewCost && (
                    <label className="product-field">
                      Preço de custo {weight ? 'por kg' : ''}

                      <div className="product-money-input">
                        <span>R$</span>

                        <input
                          value={form.costPrice}
                          onFocus={(event) => event.currentTarget.select()}
                          onChange={(event) =>
                            update(
                              'costPrice',
                              event.target.value,
                            )
                          }
                          inputMode="decimal"
                          placeholder="0,00"
                        />
                      </div>
                    </label>
                  )}

                  <label className="product-field">
                    Preço de venda {weight ? 'por kg' : ''} *

                    <div className="product-money-input">
                      <span>R$</span>

                      <input
                        value={form.salePrice}
                        onFocus={(event) => event.currentTarget.select()}
                        onChange={(event) =>
                          update(
                            'salePrice',
                            event.target.value,
                          )
                        }
                        inputMode="decimal"
                        placeholder="0,00"
                        required={!editing || canChangePrice}
                        disabled={!canChangePrice}
                      />
                    </div>
                  </label>

                </div>

                {canViewCost && (
                  <div className="product-profit-grid">

                    <div className="product-profit-card">
                      <span>Lucro bruto</span>
                      <strong
                        className={
                          grossProfit < 0
                            ? 'product-negative'
                            : ''
                        }
                      >
                        {money(grossProfit)}
                      </strong>
                    </div>

                    <div className="product-profit-card">
                      <span>Margem bruta</span>
                      <strong>
                        {price > 0
                          ? `${margin.toFixed(2).replace('.', ',')}%`
                          : '—'}
                      </strong>
                    </div>

                    <div className="product-profit-card">
                      <span>Markup</span>
                      <strong>
                        {cost > 0
                          ? `${markup.toFixed(2).replace('.', ',')}%`
                          : '—'}
                      </strong>
                    </div>

                  </div>
                )}

                {canViewCost && price > 0 && (
                  <div className="product-help">
                    <Info size={16} />

                    Valores estimados, sem descontar
                    taxas, impostos e despesas.
                  </div>
                )}

              </section>}

              {/* ESTOQUE */}

              {!form.isService && <section className="product-form-section">

                <div className="product-section-title">
                  <Warehouse size={21} />

                  <div>
                    <h3>Controle de estoque</h3>
                    <p>Configure os limites de reposição.</p>
                  </div>
                </div>

                <label className="product-checkbox">

                  <input
                    type="checkbox"
                    checked={form.controlStock}
                    onChange={(event) =>
                      update(
                        'controlStock',
                        event.target.checked,
                      )
                    }
                    disabled={
                      editing &&
                      Number(product?.currentStock ?? 0) !== 0
                    }
                  />

                  <div>
                    <strong>Controlar estoque</strong>
                    <span>
                      Registrar entradas e saídas deste produto.
                    </span>
                  </div>

                </label>

                {form.controlStock && (
                  <div className="product-form-grid">

                    <label className="product-field">
                      Estoque atual

                      <input
                        value={
                          liquidInternal ? balanceLabel(product?.currentStock ?? '0', packaging) : product?.currentStock ?? '0.000'
                        }
                        disabled
                        readOnly
                      />
                    </label>

                    <label className="product-field">
                      Unidade de estoque

                      <input
                        value={internal ? supplyUnitLabel : weight ? 'Quilograma (KG)' : 'Unidade (UN)'}
                        disabled
                        readOnly
                      />
                    </label>

                    <label className="product-field">
                      Estoque mínimo {liquidInternal ? '(embalagens)' : ''}

                      <input
                        value={form.minStock}
                        onFocus={(event) => event.currentTarget.select()}
                        inputMode="decimal"
                        onChange={(event) =>
                          update(
                            'minStock',
                            event.target.value,
                          )
                        }
                        placeholder="0"
                      />
                    </label>

                    <label className="product-field">
                      Estoque máximo {liquidInternal ? '(embalagens)' : ''}

                      <input
                        value={form.maxStock}
                        onFocus={(event) => event.currentTarget.select()}
                        inputMode="decimal"
                        onChange={(event) =>
                          update(
                            'maxStock',
                            event.target.value,
                          )
                        }
                        placeholder="Sem limite definido"
                      />
                    </label>

                  </div>
                )}

                <div className="product-help">
                  <Info size={16} />
                  O saldo atual será atualizado
                  através das movimentações de estoque.
                </div>

              </section>}

              {/* INFORMACOES ADICIONAIS */}

              <section className="product-form-section">

                <div className="product-section-title">
                  <ClipboardList size={21} />

                  <div>
                    <h3>Informações complementares</h3>
                    <p>Organização e observações internas.</p>
                  </div>
                </div>

                <div className="product-form-grid">

                  {!form.isService && form.controlStock && <label className="product-field product-field-full">
                    Localização na loja

                    <input
                      value={form.location}
                      onChange={(event) =>
                        update(
                          'location',
                          event.target.value,
                        )
                      }
                      placeholder="Ex.: Prateleira 03"
                      maxLength={100}
                    />
                  </label>}

                  <label className="product-field product-field-full">
                    Observações

                    <textarea
                      value={form.observations}
                      onChange={(event) =>
                        update(
                          'observations',
                          event.target.value,
                        )
                      }
                      placeholder="Observações internas..."
                      maxLength={2000}
                      rows={3}
                    />
                  </label>

                </div>

              </section>

            </fieldset>

          </div>

          {/* RODAPE */}

          <footer className="product-modal-footer">

            <span>* Campos obrigatórios</span>

            <div>

              <button
                type="button"
                className="catalog-button catalog-button-secondary"
                disabled={saving || catalogSaving}
                onClick={onClose}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className="catalog-button catalog-button-primary"
                disabled={
                  saving || catalogSaving || !!catalogType ||
                  (!editing && !canChangePrice)
                }
              >
                {saving ? (
                  <LoaderCircle
                    size={19}
                    className="catalog-spin"
                  />
                ) : (
                  <Check size={19} />
                )}

                {saving
                  ? 'Salvando...'
                  : 'Salvar produto'}

              </button>

            </div>

          </footer>

        </form>

      </section>

    </div>
    </ModalPortal>
  )
}
