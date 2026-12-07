import React from 'react';
import Image from 'next/image';
import { BookOpen, Bot, ClipboardCheck, FolderDown } from 'lucide-react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { Footer } from '@/components/layout/Footer';

export default async function HomePage() {
  const supabase = await createClient();
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;

  const features = [
    { 
      id: '1', 
      title: 'Bài học',
      ruTitle: 'Уроки',
      desc: 'Ngữ pháp, video và audio chuẩn phát âm',
      icon: <BookOpen size={28} strokeWidth={2.2} />, 
      href: '/student/lessons', 
      buttonLabel: 'Khám phá',
      iconStyles: 'bg-blue-50 text-blue-600 group-hover:bg-blue-100',
      buttonStyles: 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-blue-500/20'
    },
    { 
      id: '2', 
      title: 'Luyện tập AI',
      ruTitle: 'ИИ Студия',
      desc: 'Hội thoại, phản xạ nói và từ điển AI',
      icon: <Bot size={28} strokeWidth={2.2} />, 
      href: '/student/ai', 
      buttonLabel: 'Bắt đầu',
      iconStyles: 'bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100',
      buttonStyles: 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-indigo-500/20'
    },
    { 
      id: '3', 
      title: 'Kiểm tra', 
      ruTitle: 'Тесты',
      desc: 'Đánh giá kiến thức với ngân hàng đề thi',
      icon: <ClipboardCheck size={28} strokeWidth={2.2} />, 
      href: '/student/exams', 
      buttonLabel: 'Vào thi',
      iconStyles: 'bg-amber-50 text-amber-600 group-hover:bg-amber-100',
      buttonStyles: 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 shadow-amber-500/20'
    },
    { 
      id: '4', 
      title: 'Tài liệu', 
      ruTitle: 'Материалы',
      desc: 'Giáo trình, tài liệu tham khảo phong phú',
      icon: <FolderDown size={28} strokeWidth={2.2} />, 
      href: '/student/documents', 
      buttonLabel: 'Tải xuống',
      iconStyles: 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-100',
      buttonStyles: 'bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 shadow-emerald-500/20'
    },
  ];

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col justify-between relative overflow-x-hidden font-sans">
      
      {/* Background Image: Dòng sông và kiến trúc Saint Petersburg Nga */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <Image
          src="/bg.jpg"
          alt="Phong cảnh nước Nga"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
          quality={90}
        />
        {/* Lớp phủ làm dịu sáng để các card và banner nổi bật tự nhiên */}
        <div className="absolute inset-0 bg-slate-900/10 backdrop-brightness-95" />
      </div>

      <main className="flex-1 flex flex-col items-center justify-center px-4 py-4 sm:py-6 relative z-10">
        <div className="max-w-6xl w-full flex flex-col items-center">
          {/* Bố cục 2 cột: Trái (Banner + Ảnh trường), Phải (Logo + Các card chức năng xếp dọc) */}
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-stretch">
            
            {/* Cột trái: Top Banner Quân Chủng & Khoa + Ảnh tòa nhà trường */}
            <div className="lg:col-span-7 flex flex-col gap-3 sm:gap-4">
              {/* Top Banner Quân Chủng & Khoa (Theo Mục 1) */}
              <div className="text-center">
                <div className="w-full bg-[#1a5286]/95 backdrop-blur-md text-[#FFD700] px-5 sm:px-8 py-2.5 sm:py-3 rounded-2xl shadow-xl border border-blue-400/40">
                  <h1 className="text-xs sm:text-sm md:text-base lg:text-lg font-black tracking-wider uppercase drop-shadow-xs">
                    TRƯỜNG CAO ĐẲNG KỸ THUẬT PHÒNG KHÔNG-KHÔNG QUÂN
                  </h1>
                  <h2 className="text-[11px] sm:text-xs md:text-sm font-extrabold tracking-widest uppercase mt-0.5 text-amber-300">
                    KHOA CƠ BẢN-CƠ SỞ
                  </h2>
                </div>
              </div>

              {/* Ảnh Trường Cao đẳng Kỹ thuật Phòng không - Không quân */}
              <div className="flex-1 bg-white/85 backdrop-blur-xl rounded-[24px] p-2 sm:p-2.5 shadow-[0_8px_30px_rgb(0,0,0,0.12)] border border-white/70 flex flex-col">
                <div className="relative w-full aspect-[3/2] lg:aspect-auto lg:flex-1 lg:min-h-[340px] rounded-[18px] overflow-hidden">
                  <Image
                    src="/school-building.jpg"
                    alt="Trường Cao đẳng Kỹ thuật Phòng không - Không quân"
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 58vw"
                    className="object-cover object-center"
                    quality={90}
                  />
                </div>
              </div>
            </div>

            {/* Cột phải: Logo + Danh sách 4 Feature Cards xếp dọc */}
            <div className="lg:col-span-5 flex flex-col justify-between gap-3 sm:gap-3.5">
              {/* Logo ứng dụng Quyết Thắng cánh vàng CĐKT PK-KQ */}
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="relative w-48 sm:w-56 md:w-64 h-14 sm:h-16 md:h-20 drop-shadow-2xl hover:scale-105 transition-transform duration-300">
                  <Image
                    src="/logo-app.png"
                    alt="Logo Trường CĐKT PK-KQ"
                    fill
                    priority
                    sizes="(max-width: 768px) 224px, 256px"
                    className="object-contain"
                  />
                </div>
                <div className="px-4 py-1.5 rounded-xl bg-white/85 backdrop-blur-xl border border-white/80 shadow-xs text-center">
                  <p className="text-xs sm:text-sm font-extrabold text-[#1a5286] tracking-wide uppercase">
                    Phần mềm dạy học Tiếng Nga
                  </p>
                </div>
              </div>

              {/* Stack 4 Feature Cards theo chiều dọc */}
              <div className="flex flex-col gap-3 w-full">
                {features.map((item) => (
                  <Link
                    key={item.id}
                    href={user ? item.href : "/login"}
                    className="group bg-white/85 backdrop-blur-xl rounded-[20px] p-3.5 sm:p-4 shadow-[0_8px_30px_rgb(0,0,0,0.06)] border border-white/70 hover:shadow-[0_20px_40px_rgb(0,0,0,0.12)] hover:-translate-y-0.5 transition-all duration-300 flex items-center gap-3.5 relative overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    {/* Icon */}
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-colors duration-300 ${item.iconStyles}`}>
                      {item.icon}
                    </div>

                    {/* Title, Russian Subtitle & Description */}
                    <div className="flex-1 min-w-0 text-left">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <h2 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">
                          {item.title}
                        </h2>
                        <span className="text-[10px] font-bold text-slate-400/90 tracking-[0.15em] uppercase">
                          {item.ruTitle}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 leading-snug mt-0.5 font-medium line-clamp-2">
                        {item.desc}
                      </p>
                    </div>

                    {/* Action Button (đồng nhất kích thước trên toàn bộ thẻ) */}
                    <span
                      className={`shrink-0 w-28 sm:w-32 h-9 sm:h-10 flex items-center justify-center text-white font-bold rounded-xl shadow-xs group-hover:shadow-md transition-all uppercase tracking-wider text-[11px] sm:text-xs whitespace-nowrap ${item.buttonStyles}`}
                    >
                      {item.buttonLabel}
                    </span>
                  </Link>
                ))}
              </div>
            </div>

          </div>

          {/* Floating Stats Strip */}
          <div className="mt-4 sm:mt-5 flex items-center justify-center">
            <div className="inline-flex items-center gap-4 sm:gap-6 px-5 py-2 rounded-full bg-white/80 backdrop-blur-xl border border-white/90 shadow-sm flex-wrap justify-center">
              {[
                { label: 'Chủ đề', value: '50+' },
                { label: 'Bài học', value: '200+' },
                { label: 'Luyện AI', value: '24/7' },
              ].map((stat, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="font-black text-blue-600 text-xs sm:text-sm">{stat.value}</span>
                  <span className="text-slate-500 font-semibold text-[11px] sm:text-xs">{stat.label}</span>
                  {idx < 2 && <div className="hidden sm:block w-px h-3.5 bg-slate-200 ml-3" />}
                </div>
              ))}
            </div>
          </div>

        </div>
      </main>

      <div className="relative z-10">
        <Footer />
      </div>
    </div>
  );
}