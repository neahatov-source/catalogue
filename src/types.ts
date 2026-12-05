export type CatalogTemplate = 'print3d' | 'shop' | 'services' | 'universal'
export type Availability = 'in-stock' | 'order' | 'out'
export type ProfileField = { key: string; label: string }

export type CatalogProfile = {
  template: CatalogTemplate
  fields: ProfileField[]
}

export type ProductImage = { id: string; label?: string; imageId?: string; imageUrl?: string }

export type Product = {
  id: string
  name: string
  category: string
  description: string
  price: string
  dimensions: string
  material: string
  imageId?: string
  imageUrl?: string
  gallery?: ProductImage[]
  imageMissing?: boolean
  priceOverride?: boolean
  source?: 'google-sheets' | 'excel' | 'manual'
  sourceRow?: number
  sourceImageUrl?: string
  syncLocked?: boolean
  sku?: string
  code?: string
  subcategory?: string
  unit?: string
  tags?: string[]
  variants?: string[]
  availability?: Availability
  hidden?: boolean
  specs?: Record<string, string>
  createdAt?: string
  updatedAt?: string
}
