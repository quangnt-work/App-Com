// src/lib/supabase/middleware.ts
import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from '@/types/database.type'


// Định nghĩa các Route cần bảo vệ
const protectedRoutes = {
  admin: '/admin',
  student: '/student', // hoặc các route học viên
  login: '/login',
  register: '/register',
}

export async function updateSession(request: NextRequest) {
  // 1. Khởi tạo response giữ nguyên header request
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  // 2. Tạo Supabase Client
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )
          
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // ==========================================
  // 3. Xác thực người dùng qua getUser() (an toàn, verify chữ ký JWT với Supabase Auth)
  // ==========================================
  const { data: { user } } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  const isAdminRoute = path.startsWith(protectedRoutes.admin)
  const isStudentRoute = path.startsWith(protectedRoutes.student) || path.startsWith('/ai')

  // --- LOGIC BẢO VỆ ROUTE & PHÂN QUYỀN ---

  // CASE A: Chưa đăng nhập
  if (!user) {
    // Nếu cố vào trang Admin hoặc Student (bao gồm rewrite /ai/*) -> Đá về Login
    if (isAdminRoute || isStudentRoute) {
      const url = request.nextUrl.clone()
      url.pathname = protectedRoutes.login
      return NextResponse.redirect(url)
    }
  }

  // CASE B: Đã đăng nhập
  if (user) {
    // Chỉ kiểm tra role từ app_metadata hoặc bảng profiles (không dùng user_metadata vì client có thể tự sửa)
    let role: string | undefined =
      typeof user.app_metadata?.role === 'string' ? user.app_metadata.role : undefined

    if (!role && (isAdminRoute || path === protectedRoutes.login || path === protectedRoutes.register)) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()
      role = profile?.role ?? 'student'
    }

    const isAdmin = role === 'admin' || role === 'ADMIN'

    // 1. Nếu đang ở trang Auth (Login/Register) -> Redirect về trang dashboard tương ứng
    if (path === protectedRoutes.login || path === protectedRoutes.register) {
      const url = request.nextUrl.clone()
      url.pathname = isAdmin ? '/admin/dashboard' : '/'
      return NextResponse.redirect(url)
    }

    if (isAdminRoute && !isAdmin) {
      const url = request.nextUrl.clone()
      url.pathname = '/' // Trả về trang chủ nếu không có quyền admin
      return NextResponse.redirect(url)
    }
  }

  return response
}