import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export async function GET() {
  const settings = await prisma.appSetting.findMany()
  const map = Object.fromEntries(settings.map(s => [s.key, s.value]))
  return NextResponse.json(map)
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  for (const [key, value] of Object.entries(body)) {
    await prisma.appSetting.upsert({
      where: { key },
      update: { value: String(value) },
      create: { key, value: String(value) },
    })
  }
  return NextResponse.json({ ok: true })
}

export async function PUT(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const action = searchParams.get('action')

  if (action === 'reset') {
    const body = await req.json()
    if (body.confirm !== 'CONFIRMAR') {
      return NextResponse.json({ error: 'Confirmación incorrecta' }, { status: 400 })
    }
    await prisma.$executeRaw`DELETE FROM Invoice`
    await prisma.$executeRaw`DELETE FROM Expense`
    await prisma.$executeRaw`DELETE FROM Payroll`
    await prisma.$executeRaw`DELETE FROM WorkAssignment`
    await prisma.$executeRaw`DELETE FROM ReviewItem`
    await prisma.$executeRaw`DELETE FROM ImportBatch`
    await prisma.$executeRaw`DELETE FROM UploadedFile`
    await prisma.$executeRaw`DELETE FROM Client`
    await prisma.$executeRaw`DELETE FROM ClientAlias`
    return NextResponse.json({ ok: true, message: 'Base de datos reseteada' })
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 })
}
