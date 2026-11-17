import { NextResponse } from 'next/server';

export async function GET(request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { searchParams } = new URL(request.url);
  const fileUrl = searchParams.get('url');
  
  // Await the params object in Next.js 15+
  const { filename } = await params;

  if (!fileUrl) {
    return new NextResponse('Missing url parameter', { status: 400 });
  }

  try {
    // SECURITY FIX: Validate origin strictly using URL parser (prevent startsWith domain bypass)
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) {
      return new NextResponse('Server configuration error', { status: 500 });
    }
    let parsedFileUrl: URL;
    let parsedSupabaseUrl: URL;
    try {
      parsedFileUrl = new URL(fileUrl);
      parsedSupabaseUrl = new URL(supabaseUrl);
    } catch {
      return new NextResponse('Invalid URL', { status: 400 });
    }
    if (
      parsedFileUrl.origin !== parsedSupabaseUrl.origin ||
      !parsedFileUrl.pathname.startsWith('/storage/v1/object/')
    ) {
      return new NextResponse('Invalid or forbidden URL', { status: 403 });
    }

    const response = await fetch(fileUrl);
    
    if (!response.ok) {
        return new NextResponse(`Error fetching PDF: ${response.statusText}`, { status: response.status });
    }
    
    const blob = await response.blob();
    
    return new NextResponse(blob, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${encodeURIComponent(filename)}"`,
      },
    });
  } catch {
    return new NextResponse('Error fetching PDF', { status: 500 });
  }
}
