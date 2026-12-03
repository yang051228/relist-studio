export type ImageRole = 'full' | 'brand_label' | 'size_label' | 'detail' | 'defect';

export type ProductCategory = '상의' | '하의' | '외투' | '원피스' | '기타';

export type ProductStatus =
  | 'draft'
  | 'selling'
  | 'sold'
  | 'analyzing'
  | 'analysis_failed'
  | 'pending_review'
  | 'ready_to_sell'
  | 'published';

export interface ProductImage {
  url: string;
  type: ImageRole;
}

export interface AIAnalysisResult {
  brand: string;
  labeled_size: string;
  category: ProductCategory;
  sub_category: string;
  primary_color: string;
  secondary_color: string;
  design_features: string[];
  pattern: string;
  style_tags: string[];
  material: string;
  observed_wear_or_defects: string;
  confidence_notes: string;
}

export interface GeneratedCopy {
  photo_captions?: { image_index: number; headline: string; detail: string }[];
  title_candidates: string[];
  intro_description: string;
  spec_summary: string;
  hashtags: string[];
  full_post_text: string;
}

export interface ProductMetrics {
  started_at?: string | null;
  ai_completed_at?: string | null;
  reviewed_at?: string | null;
  copy_generated_at?: string | null;
  published_at?: string | null;
  modified_ai_fields?: string[];
  copy_was_edited?: boolean;
  ai_retry_count?: number;
}

export interface Product {
  id: string;
  seller_id: string;
  batch_id?: string;
  batch_order?: number;
  images: ProductImage[];
  status: ProductStatus;
  is_demo_mode?: boolean;
  ai_error?: string | null;
  ai_raw_analysis?: AIAnalysisResult | null;
  brand?: string | null;
  labeled_size?: string | null;
  category?: ProductCategory;
  sub_category?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
  design_features?: string[];
  pattern?: string | null;
  style_tags?: string[];
  material?: string | null;
  measurements?: Record<string, string | number>;
  price?: number;
  condition_grade?: string | null;
  defects?: string | null;
  is_sellable?: boolean;
  product_name?: string | null;
  generated_post?: string | null;
  generated_copy?: GeneratedCopy | null;
  final_post_text?: string | null;
  metrics?: ProductMetrics;
  created_at?: string;
  updated_at?: string;
}

export interface SellerProfile {
  id: string;
  shop_name?: string;
  main_categories?: string[];
  tone_of_voice?: string;
  use_emoji?: boolean;
  shipping_info?: string;
  post_template?: string;
  sample_posts?: string[];
  product_types?: string[];
  sales_channels?: string[];
  title_style?: string;
  tone_style?: string;
  measurement_format?: string;
  condition_format?: string;
  hashtag_rule?: string;
  shipping_policy?: string;
  purchase_method?: string;
  required_notice?: string;
  example_posts?: string[];
  updated_at?: string;
}