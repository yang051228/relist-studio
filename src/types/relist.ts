export type ImageRole = 'full' | 'brand_label' | 'size_label' | 'detail' | 'defect';

export interface ProductImage {
  url: string;
  type: ImageRole;
}

export type ProductStatus =
  | 'draft'           // 임시 저장
  | 'analyzing'       // 분석 대기/진행중
  | 'analysis_failed' // 분석 실패 (재시도 가능)
  | 'pending_review'  // 검수 대기
  | 'ready_to_sell'   // 판매 준비 완료
  | 'selling'         // 판매 중
  | 'sold';           // 판매 완료

export type ProductCategory = '상의' | '하의' | '외투' | '원피스' | '기타';

export interface AIAnalysisResult {
  brand: string;                 // 확인 불가 시 "미확인"
  labeled_size: string;          // 확인 불가 시 "미확인"
  category: ProductCategory;
  sub_category: string;
  primary_color: string;
  secondary_color: string;
  design_features: string[];
  pattern: string;
  style_tags: string[];
  material: string;              // 라벨 확인 불가 시 "미확인"
  observed_wear_or_defects: string; // 사진상 관찰되는 하자/사용감 후보
  confidence_notes: string;      // AI가 불확실하다고 판단한 부분 메모
}

export interface ProductMetrics {
  started_at: string | null;
  ai_completed_at: string | null;
  reviewed_at: string | null;
  copy_generated_at: string | null;
  published_at: string | null;
  modified_ai_fields: string[];
  copy_was_edited: boolean;
  ai_retry_count: number;
}

export interface Product {
  id: string;
  seller_id: string;
  batch_id: string | null;
  batch_order: number;
  images: ProductImage[];
  brand: string;
  product_name: string;
  title_candidates: string[];
  category: ProductCategory;
  sub_category: string;
  primary_color: string;
  secondary_color: string;
  labeled_size: string;
  measurements: Record<string, string>;
  price: number;
  condition_grade: string;
  design_features: string[];
  pattern: string;
  style_tags: string[];
  material: string;
  defects: string;
  is_sellable: boolean;
  ai_raw_analysis: AIAnalysisResult | null;
  ai_error: string | null;
  is_demo_mode: boolean;
  generated_post: string;
  hashtags: string[];
  status: ProductStatus;
  metrics: ProductMetrics;
  created_at: string;
  updated_at: string;
}

export interface SellerProfile {
  id: string;
  shop_name: string;
  main_categories: string[];
  sales_channels: string[];
  title_style: string;
  tone_of_voice: string;
  use_emoji: boolean;
  measurement_format: string;
  shipping_info: string;
  purchase_method: string;
  required_notice: string;
  post_template: string;
  sample_posts: string[];
}