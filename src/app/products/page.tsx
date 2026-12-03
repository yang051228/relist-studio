'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Product, ProductStatus } from '@/types/relist';
import { Plus, Search, Trash2, ExternalLink, ClipboardCheck } from 'lucide-react';

const STATUS_BADGE: Record<ProductStatus, { label: string; style: string }> = {
  draft: { label: '임시 저장', style: 'bg-slate-100 text-slate-600' },
  analyzing: { label: 'AI 분석 중', style: 'bg-amber-100 text-amber-700' },
  analysis_failed: { label: '분석 실패', style: 'bg-red-100 text-red-700' },
  pending_review: { label: '검수 대기', style: 'bg-blue-100 text-blue-700' },
  ready_to_sell: { label: '판매 준비 완료', style: 'bg-indigo-100 text-indigo-700' },
  selling: { label: '판매 중', style: 'bg-emerald-100 text-emerald-700' },
  published: { label: '게시 완료', style: 'bg-emerald-100 text-emerald-700' },
  sold: { label: '판매 완료', style: 'bg-slate-800 text-white' },
};

export default function ProductListPage() {
  const router = useRouter();
  const supabase = createClient();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchProducts = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push('/login');
      return;
    }

    const { data } = await supabase
      .from('products')
      .select('*')
      .order('created_at', { ascending: false });

    if (data) setProducts(data as Product[]);
    setLoading(false);
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleDelete = async (id: string) => {
    if (!confirm('이 상품을 데이터베이스에서 삭제하시겠습니까?')) return;
    await supabase.from('products').delete().eq('id', id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
  };

  const filteredProducts = products.filter((p) => {
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
    const q = searchQuery.toLowerCase();
    const matchesQuery =
      !q ||
      p.brand?.toLowerCase().includes(q) ||
      p.product_name?.toLowerCase().includes(q) ||
      p.sub_category?.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">상품 데이터베이스 관리</h1>
          <p className="text-sm text-slate-500 mt-1">
            등록된 총 {products.length}개의 의류 재고 및 상품화 진행 상태를 관리합니다.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/products/review"
            className="flex items-center gap-1.5 px-4 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-sm font-semibold text-slate-700"
          >
            <ClipboardCheck className="w-4 h-4 text-blue-600" />
            검수 대기 이어하기
          </Link>
          <Link
            href="/products/new"
            className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />새 상품 등록
          </Link>
        </div>
      </div>

      {/* 검색 및 상태 필터 바 */}
      <div className="flex flex-col md:flex-row gap-3 justify-between bg-white p-4 rounded-xl border border-slate-200">
        <div className="flex gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {[
            { key: 'all', label: '전체' },
            { key: 'pending_review', label: '검수 대기' },
            { key: 'ready_to_sell', label: '판매 준비' },
            { key: 'selling', label: '판매 중' },
            { key: 'sold', label: '판매 완료' },
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition ${
                statusFilter === tab.key
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="브랜드, 품목, 상품명 검색..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-sm"
          />
        </div>
      </div>

      {/* 상품 목록 테이블 */}
      {loading ? (
        <div className="p-12 text-center text-slate-500">상품 목록을 불러오는 중...</div>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <p className="text-slate-600 font-medium">조건에 해당하는 상품이 없습니다.</p>
          <Link
            href="/products/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold"
          >
            <Plus className="w-4 h-4" />첫 상품 등록하러 가기
          </Link>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="p-3.5">이미지</th>
                  <th className="p-3.5">상태</th>
                  <th className="p-3.5">브랜드 / 상품명</th>
                  <th className="p-3.5">분류 / 사이즈</th>
                  <th className="p-3.5">판매가</th>
                  <th className="p-3.5">등록일</th>
                  <th className="p-3.5 text-right">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredProducts.map((prod) => {
                  const badge = STATUS_BADGE[prod.status] || STATUS_BADGE.draft;
                  return (
                    <tr key={prod.id} className="hover:bg-slate-50 transition">
                      <td className="p-3.5">
                        {prod.images?.[0] ? (
                          <img
                            src={prod.images[0].url}
                            alt="썸네일"
                            className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-lg bg-slate-100" />
                        )}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-xs font-semibold ${badge.style}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{prod.brand || '미확인'}</div>
                        <div className="text-xs text-slate-500 line-clamp-1">
                          {prod.product_name || prod.sub_category || '상품명 미생성'}
                        </div>
                      </td>
                      <td className="p-3.5 text-xs text-slate-600">
                        <div>{prod.category} · {prod.sub_category}</div>
                        <div className="text-slate-400">표기: {prod.labeled_size || '미확인'}</div>
                      </td>
                      <td className="p-3.5 font-semibold text-slate-900">
                        {prod.price ? `${prod.price.toLocaleString()}원` : '-'}
                      </td>
                      <td className="p-3.5 text-xs text-slate-500">
                        {prod.created_at && Number.isFinite(Date.parse(prod.created_at)) ? new Date(prod.created_at).toLocaleDateString('ko-KR') : '-'}
                      </td>
                      <td className="p-3.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={
                              prod.status === 'pending_review' || prod.status === 'analysis_failed'
                                ? `/products/review${prod.batch_id ? `?batchId=${prod.batch_id}` : ''}`
                                : `/products/${prod.id}`
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 rounded text-xs font-semibold text-slate-700"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            {prod.status === 'pending_review' ? '검수하기' : '상세/게시글'}
                          </Link>
                          <button
                            onClick={() => handleDelete(prod.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            title="삭제"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}