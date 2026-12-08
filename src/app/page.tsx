import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

export default async function HomePage() {
  const supabase = await createClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;

  const features = [
    { id: '1', title: 'Bài học', href: '/student/lessons' },
    { id: '2', title: 'Luyện tập AI', href: '/student/ai' },
    { id: '3', title: 'Kiểm tra', href: '/student/exams' },
    { id: '4', title: 'Tài liệu', href: '/student/documents' },
  ];

  return (
    <main className="min-h-[calc(100vh-3.5rem)] md:min-h-[calc(100vh-4rem)] lg:h-[calc(100vh-4rem)] w-full grid grid-cols-1 lg:grid-cols-[1.85fr_1fr] bg-[#1a5286] font-sans overflow-x-hidden">
      {/* Cột trái: Banner đơn vị + Ảnh toàn màn hình cột trái */}
      <section className="flex flex-col min-h-0">
        <div className="bg-[#1a5286] text-[#FFD700] px-4 sm:px-8 py-3 sm:py-4 text-center shrink-0 border-b border-white/15">
          <h1 className="text-xs sm:text-sm md:text-base lg:text-lg font-black tracking-wider uppercase drop-shadow-xs">
            TRƯỜNG CAO ĐẲNG KỸ THUẬT PHÒNG KHÔNG - KHÔNG QUÂN
          </h1>
          <h2 className="text-[11px] sm:text-xs md:text-sm font-extrabold tracking-widest uppercase mt-0.5 text-amber-300">
            KHOA CƠ BẢN - CƠ SỞ
          </h2>
        </div>

        <div className="relative flex-1 w-full min-h-[280px] sm:min-h-[380px] lg:min-h-0 overflow-hidden bg-slate-900">
          <Image
            src="/school-building.jpg"
            alt="Trường Cao đẳng Kỹ thuật Phòng không - Không quân"
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 65vw"
            className="object-cover object-center"
            quality={90}
          />
        </div>
      </section>

      {/* Cột phải: Logo + Tiêu đề phần mềm + 4 thẻ đơn giản xếp dọc + Thông tin chủ nhiệm đề tài */}
      <aside className="bg-gradient-to-b from-[#1a5286] to-[#133b63] text-white flex flex-col justify-between items-center px-6 sm:px-10 py-6 sm:py-8 lg:h-full lg:border-l lg:border-white/15">
        {/* Logo & Tiêu đề phần mềm */}
        <div className="w-full flex flex-col items-center text-center gap-3 shrink-0">
          <div className="relative w-48 sm:w-56 xl:w-64 h-16 sm:h-20 drop-shadow-2xl">
            <Image
              src="/logo-app.png"
              alt="Logo Trường CĐKT PK-KQ"
              fill
              priority
              sizes="(max-width: 768px) 224px, 256px"
              className="object-contain"
            />
          </div>
          <h3 className="text-sm sm:text-base xl:text-lg font-extrabold tracking-wide uppercase text-white leading-snug max-w-sm">
            Phần mềm hỗ trợ giảng dạy và tự học tiếng Nga
          </h3>
        </div>

        {/* Danh sách 4 thẻ chữ đơn giản, vuông vức, kích thước đồng nhất */}
        <nav
          aria-label="Chức năng chính"
          className="w-full max-w-[320px] xl:max-w-[360px] flex flex-col gap-3 sm:gap-3.5 my-auto py-5"
        >
          {features.map((item) => (
            <Link
              key={item.id}
              href={user ? item.href : '/login'}
              className="w-full h-12 sm:h-14 bg-slate-100 hover:bg-white text-[#1a5286] font-extrabold text-sm sm:text-base tracking-wider uppercase rounded-[3px] shadow-md hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-center text-center px-4 border border-white/80 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              {item.title}
            </Link>
          ))}
        </nav>

        {/* Thông tin chủ nhiệm đề tài (chuyển từ Footer lên dưới các card) */}
        <div className="w-full text-center pt-3 border-t border-white/15 space-y-0.5 shrink-0">
          <p className="text-xs sm:text-sm font-extrabold tracking-wider uppercase text-[#FFD700]">
            CHỦ NHIỆM ĐỀ TÀI
          </p>
          <p className="text-xs sm:text-sm font-semibold text-white">
            Thượng úy Phạm Quang Anh
          </p>
          <p className="text-[11px] sm:text-xs font-medium text-blue-200/90 uppercase tracking-wide">
            Bộ môn Ngoại ngữ Tin học · Khoa Cơ bản - Cơ sở
          </p>
        </div>
      </aside>
    </main>
  );
}
